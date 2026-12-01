param([string]$TermCode = '')
$ErrorActionPreference = 'Stop'
$base = 'https://banner.denison.edu/StudentRegistrationSsb/ssb'
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$terms = Invoke-RestMethod -Uri "$base/classSearch/getTerms?offset=1&max=50" -WebSession $session
$term = if ($TermCode) { $terms | Where-Object { $_.code -eq $TermCode } | Select-Object -First 1 } else { $terms | Where-Object { $_.description -match 'Semester' -and $_.description -notmatch 'View Only' } | Select-Object -First 1 }
if (-not $term) { throw 'No current semester was returned; preserving the previous schedule.' }
Write-Output "Fetching $($term.description) ($($term.code))."
$null = Invoke-WebRequest -Uri "$base/term/termSelection?mode=search" -WebSession $session
$selection = Invoke-RestMethod -Uri "$base/term/search?mode=search" -Method Post -Body @{term=$term.code;studyPath='';studyPathText='';student='';altPin=''} -WebSession $session
if (-not $selection.fwdURL) { throw 'Banner did not accept the selected term.' }
$null = Invoke-WebRequest -Uri "$base/classSearch/classSearch" -WebSession $session
$sections = @(); $offset = 0; $total = $null
do {
  $page = Invoke-RestMethod -Uri "$base/searchResults/searchResults?txt_term=$($term.code)&pageOffset=$offset&pageMaxSize=100&sortColumn=subjectDescription&sortDirection=asc" -WebSession $session
  if (-not $page.success -or ($null -ne $total -and $total -ne $page.totalCount)) { throw 'Banner returned an inconsistent schedule.' }
  $total = $page.totalCount
  $items = @($page.data)
  if (-not $items.Count -and $offset -lt $total) { throw 'Banner returned an incomplete schedule.' }
  foreach ($item in $items) {
    $sections += [ordered]@{ code = "$($item.subject) $($item.courseNumber)"; title = [System.Net.WebUtility]::HtmlDecode($item.courseTitle); section = $item.sequenceNumber; crn = $item.courseReferenceNumber; instructors = @($item.faculty | ForEach-Object { $_.displayName }); attributes = @($item.sectionAttributes | ForEach-Object { [System.Net.WebUtility]::HtmlDecode($_.description) }); meetings = @($item.meetingsFaculty | ForEach-Object { $_.meetingTime } | Where-Object { $_ } | ForEach-Object { $meeting = $_; [ordered]@{ days = @('monday','tuesday','wednesday','thursday','friday','saturday','sunday' | Where-Object { $meeting.$_ }); start = $meeting.beginTime; end = $meeting.endTime; building = $meeting.buildingDescription; room = $meeting.room } }) }
  }
  $offset += $items.Count
} while ($offset -lt $total)
$uniqueCount = @($sections | ForEach-Object { $_.crn } | Sort-Object -Unique).Count
if ($sections.Count -ne $total -or $total -lt 100 -or $uniqueCount -ne $total) { throw "Schedule validation failed: $($sections.Count) records, $uniqueCount unique CRNs, expected $total; preserving previous data." }
$output = [ordered]@{ term = $term.description; termCode = $term.code; retrievedAt = (Get-Date).ToUniversalTime().ToString('o'); source = 'https://banner.denison.edu/StudentRegistrationSsb/ssb/classSearch/classSearch'; total = $total; sections = $sections }
$json = $output | ConvertTo-Json -Depth 12 -Compress
$target = Join-Path $PSScriptRoot "../data/schedule-$($term.code).json"
[System.IO.File]::WriteAllText([System.IO.Path]::GetFullPath($target), $json, [System.Text.UTF8Encoding]::new($false))
if (-not $TermCode) {
  $currentTarget = Join-Path $PSScriptRoot '../data/schedule.json'
  [System.IO.File]::WriteAllText([System.IO.Path]::GetFullPath($currentTarget), $json, [System.Text.UTF8Encoding]::new($false))
}
$index = @(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot '../data') -Filter 'schedule-*.json' | Where-Object { $_.BaseName -match '^schedule-(20\d{2}(20|40))$' } | ForEach-Object {
  $saved = Get-Content -Raw -LiteralPath $_.FullName | ConvertFrom-Json
  if ($saved.termCode -ne $_.BaseName.Substring(9) -or @($saved.sections).Count -ne $saved.total -or $saved.total -lt 100) { throw "Invalid archived schedule: $($_.Name)" }
  [ordered]@{code=$saved.termCode;label=($saved.term -replace '\s*\(View Only\)', '')}
} | Sort-Object { $_.code } -Descending)
if (-not $index.Count) { throw 'No valid semester schedules available for the index.' }
$indexPath = Join-Path $PSScriptRoot '../data/schedule-index.json'
[System.IO.File]::WriteAllText([System.IO.Path]::GetFullPath($indexPath), (ConvertTo-Json -InputObject $index -Depth 4 -Compress), [System.Text.UTF8Encoding]::new($false))
Write-Output "Imported $($sections.Count) sections for $($term.description)."
