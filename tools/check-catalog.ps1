param([switch]$Initialize, [switch]$UpdateBaseline)
$ErrorActionPreference = 'Stop'
$base = 'https://catalog.denison.edu'
$path = Join-Path $PSScriptRoot '../data/catalog-baseline.json'
$index = (Invoke-WebRequest -Uri "$base/catalog/courses-of-study/" -TimeoutSec 60).Content
$editionMatch = [regex]::Match($index, '(20\d{2})\s*[-–]\s*(20\d{2})\s+Edition', 'IgnoreCase')
if (-not $editionMatch.Success) { throw 'Could not identify the catalog edition; no comparison was made.' }
$edition = "$($editionMatch.Groups[1].Value)-$($editionMatch.Groups[2].Value)"
$slugs = @([regex]::Matches($index, 'href="/catalog/courses-of-study/([^/"#?]+)/"') | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique)
if ($slugs.Count -lt 40) { throw "Catalog index contained only $($slugs.Count) program pages; check aborted." }
$results = @($slugs | ForEach-Object -ThrottleLimit 5 -Parallel {
  $slug = $_
  try {
    $html = (Invoke-WebRequest -Uri "https://catalog.denison.edu/catalog/courses-of-study/$slug/" -TimeoutSec 60).Content
    $m = [regex]::Match($html, '<div id="requirementstextcontainer"[\s\S]*?(?=<div id="[^"]+textcontainer")', 'IgnoreCase')
    if (-not $m.Success) { return [pscustomobject]@{ slug=$slug; hash='no-requirements-container' } }
    $text = [regex]::Replace($m.Value, '<(script|style|nav)\b[^>]*>[\s\S]*?</\1>', ' ', 'IgnoreCase')
    $text = [System.Net.WebUtility]::HtmlDecode([regex]::Replace($text, '<[^>]+>', ' '))
    $text = [regex]::Replace($text, '\s+', ' ').Trim()
    if (-not $text) { throw 'Requirements container was empty.' }
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($text)
    $hash = [System.Convert]::ToHexString([System.Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()
    [pscustomobject]@{ slug=$slug; hash=$hash }
  } catch { [pscustomobject]@{ slug=$slug; error=$_.Exception.Message } }
})
$errors = @($results | Where-Object { $_.error })
if ($errors.Count -or $results.Count -ne $slugs.Count) { throw "Catalog retrieval failed for: $(($errors.slug) -join ', '). No baseline was changed." }
$pages = [ordered]@{}
foreach ($result in ($results | Sort-Object slug)) { $pages[$result.slug] = $result.hash }
if ($Initialize -or $UpdateBaseline) {
  if ($Initialize -and (Test-Path -LiteralPath $path)) { throw 'Baseline already exists; refusing to replace it.' }
  $baseline = [ordered]@{ edition=$edition; capturedAt=[DateTime]::UtcNow.ToString('o'); pages=$pages }
  [System.IO.File]::WriteAllText([System.IO.Path]::GetFullPath($path), ($baseline | ConvertTo-Json -Depth 6), [System.Text.UTF8Encoding]::new($false))
  Write-Output "Saved baseline for $edition with $($pages.Count) program pages."
  return
}
if (-not (Test-Path -LiteralPath $path)) { throw 'Catalog baseline is missing.' }
$baseline = Get-Content -Raw -LiteralPath $path | ConvertFrom-Json -AsHashtable
$changes = [System.Collections.Generic.List[string]]::new()
if ($baseline.edition -ne $edition) { $changes.Add("Catalog edition changed: $($baseline.edition) to $edition") }
foreach ($slug in $pages.Keys) {
  if (-not $baseline.pages.ContainsKey($slug)) { $changes.Add("New page: $slug") }
  elseif ($baseline.pages[$slug] -ne $pages[$slug]) { $changes.Add("Requirements changed: $slug — $base/catalog/courses-of-study/$slug/") }
}
foreach ($slug in $baseline.pages.Keys) { if (-not $pages.Contains($slug)) { $changes.Add("Page removed: $slug") } }
if ($changes.Count) {
  $report = "## Denison catalog changes need review`n`n" + (($changes | ForEach-Object { "- $_" }) -join "`n") + "`n`nCompare these pages with the app and update its data and baseline only after reviewing the changes.`n"
  if ($env:GITHUB_STEP_SUMMARY) { [System.IO.File]::AppendAllText($env:GITHUB_STEP_SUMMARY, $report) }
  Write-Output $report
  throw 'Catalog differences detected; review the workflow summary.'
}
$message = "No catalog differences detected in $($pages.Count) program pages ($edition)."
if ($env:GITHUB_STEP_SUMMARY) { [System.IO.File]::AppendAllText($env:GITHUB_STEP_SUMMARY, "## Denison catalog check`n`n$message`n") }
Write-Output $message
