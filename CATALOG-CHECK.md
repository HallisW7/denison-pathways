# Catalog check

The GitHub Actions workflow **Check Denison catalog** runs on the 1st and 15th of each month and can also be started manually. It compares the catalog edition, program list, and normalized requirement text of each program page against `data/catalog-baseline.json`. The summary identifies changed pages; a failed run indicates either a difference or a retrieval problem. Check the run log to distinguish them.

The workflow reports differences for human review. It does not change the app's requirements. Review a changed page against the app and make any necessary corrections before accepting a new baseline. After review, run `pwsh -NoProfile -File tools/check-catalog.ps1 -UpdateBaseline`, review the baseline change, and commit it with the corresponding app-data updates.

This check does not validate course descriptions, interpret degree rules, or certify the planner. The separate schedule workflow refreshes the current published class schedule weekly.
