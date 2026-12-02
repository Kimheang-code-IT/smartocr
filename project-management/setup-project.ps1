#Requires -Version 5.1
<#
.SYNOPSIS
  Create or reuse the SmartOCR Group 11 GitHub Projects (V2) board and import open issues and PRs.
.DESCRIPTION
  Run on a Windows computer with GitHub CLI authenticated as Kimheang-code-IT.
  The script is idempotent and safe to rerun:
    - reuses an existing project with the same title,
    - does not overwrite existing fields, field choices or project item values,
    - skips issues/PRs that are already in the project,
    - never reopens closed issues, never merges PRs and never marks merged PRs Done.
  Views cannot be created through the GitHub API; see project-management/README.md for manual UI steps.
  Assignments are suggestions only (Suggested Owner field); real GitHub assignees are managed by people.
.PARAMETER Owner
  GitHub login that owns the project (user account).
.PARAMETER Repo
  Repository to link and import from.
.PARAMETER ProjectTitle
  Exact project title to reuse or create.
.PARAMETER DryRun
  Print planned actions without changing anything (same as -WhatIf).
.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\setup-project.ps1 -DryRun
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [string]$Owner = "Kimheang-code-IT",
  [string]$Repo = "Kimheang-code-IT/smartocr",
  [string]$ProjectTitle = "SmartOCR — Group 11 Thesis Management",
  [switch]$DryRun
)

if ($DryRun) { $WhatIfPreference = $true }
# Native stderr is checked explicitly via $LASTEXITCODE, so terminating on stderr records is not wanted.
$ErrorActionPreference = "Continue"

function Fail {
  param([string]$Message, [int]$Code = 1)
  Write-Host "ERROR: $Message" -ForegroundColor Red
  exit $Code
}

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
  Fail "GitHub CLI (gh) is not installed. Install it with: winget install --id GitHub.cli -e" 2
}
$ghVersion = (& gh --version) | Select-Object -First 1
Write-Host "Using $ghVersion"

function Invoke-Gh {
  param([Parameter(Mandatory = $true)][string[]]$GhArguments, [switch]$AllowFailure)
  for ($attempt = 1; $attempt -le 3; $attempt++) {
    $output = & gh @GhArguments 2>&1
    if ($LASTEXITCODE -eq 0) { return $output }
    $text = ($output | Out-String)
    if ($text -match "(?i)rate limit|network|timed out|connection (refused|reset)|HTTP 5\d\d" -and $attempt -lt 3) {
      Write-Host "Transient failure (attempt $attempt/3). Retrying in 5 seconds..." -ForegroundColor Yellow
      Start-Sleep -Seconds 5
      continue
    }
    if ($AllowFailure) { return $text }
    Fail "gh $($GhArguments -join ' ') failed:`n$text" 4
  }
}

# ---------------------------------------------------------------- authentication
Write-Host "Checking GitHub CLI authentication..." -ForegroundColor Cyan
$authOutput = (& gh auth status 2>&1 | Out-String)
if ($LASTEXITCODE -ne 0) {
  Fail "Not authenticated. Run 'gh auth login' first.`n$authOutput" 3
}
if ($authOutput -notmatch "Logged in to") {
  Fail "No active GitHub authentication found. Run 'gh auth login' first.`n$authOutput" 3
}
Write-Host ($authOutput -split "`n" | Where-Object { $_ -match "Logged in" } | Select-Object -First 1).Trim()

# ---------------------------------------------------------------- project scope check
Write-Host "Checking GitHub Projects access..." -ForegroundColor Cyan
$probe = Invoke-Gh @("project", "list", "--owner", $Owner, "--limit", "1", "--format", "json") -AllowFailure
if ($null -ne $probe -and $probe -match "missing required scopes") {
  Fail "The GitHub token lacks the Projects scope. Run: gh auth refresh -s read:project,project -h github.com  (then rerun this script)." 3
}

# ---------------------------------------------------------------- find or create project
Write-Host "Searching for existing GitHub Projects..." -ForegroundColor Cyan
$projects = (Invoke-Gh @("project", "list", "--owner", $Owner, "--limit", "100", "--format", "json") | Out-String | ConvertFrom-Json).projects
$project = @($projects) | Where-Object { $_.title -eq $ProjectTitle } | Select-Object -First 1
if ($null -eq $project) {
  # Tolerant fallback in case of encoding differences in the title.
  $project = @($projects) | Where-Object { $_.title -like "*SmartOCR*" -and $_.title -like "*Group 11*" } | Select-Object -First 1
  if ($project) { Write-Host "Reusing similar project title: '$($project.title)'" -ForegroundColor Yellow }
}
if ($null -eq $project) {
  if ($WhatIfPreference) {
    Write-Host "[DRYRUN] Would create private project '$ProjectTitle' for owner $Owner"
    Write-Host "[DRYRUN] Would link repository $Repo"
    Write-Host "[DRYRUN] Would create missing fields: Phase, Priority, Workstream, Week, Suggested Owner, Risk, Supervisor Review, Start Date, Due Date, Estimated Hours (existing fields preserved)"
    Write-Host "[DRYRUN] Would import open issues matching '[Pn]/[BACKEND]' titles and open pull requests (Status = In Review); existing items skipped"
    Write-Host "[DRYRUN] Status options Backlog/Ready/In Progress/In Review/Testing/Done/Blocked would be ensured on the built-in Status field"
    Write-Host "Dry run complete. No changes were made." -ForegroundColor Green
    exit 0
  }
  Write-Host "Creating private project '$ProjectTitle'..."
  $project = Invoke-Gh @("project", "create", "--owner", $Owner, "--title", $ProjectTitle, "--format", "json") | Out-String | ConvertFrom-Json
}
$number = [int]$project.number
if ($number -le 0) { Fail "Project number not found. Check: gh project list --owner $Owner" 4 }
Write-Host "Using project #$number : $($project.title)"

# ---------------------------------------------------------------- project settings (only change what differs)
$viewJson = Invoke-Gh @("project", "view", "$number", "--owner", $Owner, "--format", "json") | Out-String | ConvertFrom-Json
$desiredDescription = "SmartOCR Group 11: 3-member OCR thesis, official AUB/FST seven-phase, 20-week roadmap, research, implementation, QA and defense."
if ($viewJson.shortDescription -ne $desiredDescription) {
  if ($WhatIfPreference) {
    Write-Host "[DRYRUN] Would update project description (current: '$($viewJson.shortDescription)')"
  } else {
    $null = Invoke-Gh @("project", "edit", "$number", "--owner", $Owner, "--description", $desiredDescription)
    Write-Host "Updated project description."
  }
}
if ($viewJson.public -eq $true) {
  if ($WhatIfPreference) { Write-Host "[DRYRUN] Would set project visibility to PRIVATE" }
  else {
    $null = Invoke-Gh @("project", "edit", "$number", "--owner", $Owner, "--visibility", "PRIVATE")
    Write-Host "Project visibility set to PRIVATE."
  }
}
$linkResult = Invoke-Gh @("project", "link", "$number", "--owner", $Owner, "--repo", $Repo) -AllowFailure
if ($LASTEXITCODE -eq 0) { Write-Host "Project #$number linked to $Repo" }
else { Write-Host "Repository link: $($linkResult.Trim())" }

# ---------------------------------------------------------------- fields
$fieldListJson = Invoke-Gh @("project", "field-list", "$number", "--owner", $Owner, "--format", "json") | Out-String | ConvertFrom-Json
$existingFields = @($fieldListJson.fields)
if ($existingFields.Count -eq 0) { $existingFields = @($fieldListJson) }
function Get-FieldByName { param([string]$Name)
  @($script:existingFields) | Where-Object { $_.name -eq $Name } | Select-Object -First 1
}
# field-list JSON exposes "type" (ProjectV2SingleSelectField, ...) - normalize to the gh --data-type names.
function Get-FieldKind { param($Field)
  switch ($Field.type) {
    "ProjectV2SingleSelectField" { "SINGLE_SELECT" }
    "ProjectV2NumberField" { "NUMBER" }
    "ProjectV2DateField" { "DATE" }
    default { "TEXT" }
  }
}
$ghTypeToApiType = @{
  "SINGLE_SELECT" = "ProjectV2SingleSelectField"; "DATE" = "ProjectV2DateField"
  "NUMBER" = "ProjectV2NumberField"; "TEXT" = "ProjectV2Field"
}

$fields = @(
  @{ name = "Phase"; type = "SINGLE_SELECT"; opts = "P1 Topic,P2 Proposal,P3 Design,P4 Implementation,P5 Testing,P6 Thesis Report,P7 Defense" },
  @{ name = "Priority"; type = "SINGLE_SELECT"; opts = "Critical,High,Medium,Low" },
  @{ name = "Workstream"; type = "SINGLE_SELECT"; opts = "Research,Frontend,Backend,Database,OCR & AI,Security,DevOps,Testing & QA,Thesis & Documentation" },
  @{ name = "Week"; type = "TEXT" },
  @{ name = "Suggested Owner"; type = "TEXT" },
  @{ name = "Risk"; type = "SINGLE_SELECT"; opts = "High,Medium,Low" },
  @{ name = "Supervisor Review"; type = "SINGLE_SELECT"; opts = "Not Required,Pending,Changes Requested,Approved" },
  @{ name = "Start Date"; type = "DATE" },
  @{ name = "Due Date"; type = "DATE" },
  @{ name = "Estimated Hours"; type = "NUMBER" }
)

foreach ($field in $fields) {
  $existing = Get-FieldByName -Name $field.name
  if ($existing) {
    $existingKind = Get-FieldKind $existing
    if ($existingKind -ne $field.type) {
      Write-Host "Field exists with different type, preserved as-is: $($field.name) ($($existing.type))" -ForegroundColor Yellow
    } else { Write-Host "Field already exists: $($field.name)" }
    continue
  }
  $createArgs = @("project", "field-create", "$number", "--owner", $Owner, "--name", $field.name, "--data-type", $field.type)
  if ($field.type -eq "SINGLE_SELECT") { $createArgs += @("--single-select-options", $field.opts) }
  if ($WhatIfPreference) { Write-Host "[DRYRUN] Would create field: $($field.name) ($($field.type))" }
  else {
    $null = Invoke-Gh $createArgs
    Write-Host "Created field: $($field.name)"
    $script:existingFields = @(Invoke-Gh @("project", "field-list", "$number", "--owner", $Owner, "--format", "json") | Out-String | ConvertFrom-Json).fields
  }
}

# Built-in Status options: the GitHub CLI cannot modify them; use GraphQL, adding only missing options
# while preserving existing options and their colors.
$statusField = Get-FieldByName -Name "Status"
$desiredStatusOptions = @("Backlog", "Ready", "In Progress", "In Review", "Testing", "Done", "Blocked")
$newStatusColors = @{ "Backlog" = "GRAY"; "Ready" = "BLUE"; "In Review" = "ORANGE"; "Testing" = "PINK"; "Blocked" = "RED" }
if ($statusField -and (Get-FieldKind $statusField) -eq "SINGLE_SELECT") {
  # Fetch live options incl. color, because gh project field-list output omits color.
  $query = 'query($owner: String!, $number: Int!) { user(login: $owner) { projectV2(number: $number) { field(name: "Status") { ... on ProjectV2SingleSelectField { id options { name color } } } } } }'
  $probeBody = @{ query = $query; variables = @{ owner = $Owner; number = $number } } | ConvertTo-Json -Depth 5
  $probe = ($probeBody | gh api graphql --input - 2>$null) | Out-String | ConvertFrom-Json
  if ($null -eq $probe.data.user.projectV2.field) {
    Write-Host "Could not read the built-in Status field via GraphQL. Verify its options in the UI." -ForegroundColor Yellow
  } else {
    $statusOptions = @($probe.data.user.projectV2.field.options | ForEach-Object { $_.name })
    $missingStatus = @($desiredStatusOptions | Where-Object { $statusOptions -notcontains $_ })
    if ($missingStatus.Count -gt 0) {
      if ($WhatIfPreference) {
        Write-Host "[DRYRUN] Would add Status options: $($missingStatus -join ', ')"
      } else {
        $allOptions = @($probe.data.user.projectV2.field.options | ForEach-Object { @{ name = $_.name; color = $_.color; description = "" } })
        foreach ($opt in $missingStatus) { $allOptions += @{ name = $opt; color = $newStatusColors[$opt]; description = "" } }
        $mutation = 'mutation($fieldId: ID!, $options: [ProjectV2SingleSelectFieldOptionInput!]!) { updateProjectV2Field(input: {fieldId: $fieldId, singleSelectOptions: $options}) { projectV2Field { ... on ProjectV2SingleSelectField { options { name } } } } }'
        $body = @{ query = $mutation; variables = @{ fieldId = $probe.data.user.projectV2.field.id; options = $allOptions } } | ConvertTo-Json -Depth 6
        $null = $body | gh api graphql --input - 2>&1
        if ($LASTEXITCODE -ne 0) {
          Write-Host "Could not update built-in Status options via GraphQL. Add them in the UI: Project > Status field > manage options. Missing: $($missingStatus -join ', ')" -ForegroundColor Yellow
        } else {
          Write-Host "Added Status options: $($missingStatus -join ', ')"
          $script:existingFields = @(Invoke-Gh @("project", "field-list", "$number", "--owner", $Owner, "--format", "json") | Out-String | ConvertFrom-Json).fields
        }
      }
    } else { Write-Host "Status options already complete: $($statusOptions -join ', ')" }
  }
} else {
  Write-Host "Built-in Status field: options must be checked in the GitHub UI (CLI cannot edit it)." -ForegroundColor Yellow
}

# ---------------------------------------------------------------- import issues
Write-Host "Fetching repository issues..." -ForegroundColor Cyan
$issues = Invoke-Gh @("issue", "list", "--repo", $Repo, "--state", "open", "--limit", "200", "--json", "number,title,url,body") | Out-String | ConvertFrom-Json
$issues = @($issues | Where-Object { $_.title -match '^\[(?:P[1-7]|BACKEND)\]' })

Write-Host "Reading existing project items..." -ForegroundColor Cyan
$itemsJson = Invoke-Gh @("project", "item-list", "$number", "--owner", $Owner, "--limit", "300", "--format", "json") | Out-String | ConvertFrom-Json
$existingUrls = @{}
foreach ($item in @($itemsJson.items)) {
  if ($item.content.url) { $existingUrls[[string]$item.content.url] = $true }
}

# Suggested Owner: parsed from issue body metadata, mapped to GitHub usernames.
function Get-SuggestedOwner {
  param([string]$Body)
  if ([string]::IsNullOrWhiteSpace($Body)) { return "" }
  $line = ($Body -split "`n" | Where-Object { $_ -match '^\*\*(?:Suggested role|Lead):\*\*' } | Select-Object -First 1)
  if (-not $line) { $line = ($Body -split "`n" | Where-Object { $_ -match '^Suggested owner:' } | Select-Object -First 1) }
  if (-not $line) { return "" }
  $name = ($line -replace '^\*\*(?:Suggested role|Lead):\*\*', '' -replace '^Suggested owner:', '').Trim()
  if (-not $name) { return "" }
  switch -Regex ($name) {
    'Vongvechika|Ladychka' { return "Ladychka" }
    'Sokry|SOKRY2025' { return "SOKRY2025" }
    'Kimheang' { return "Kimheang-code-IT" }
    default { return $name }
  }
}

$phaseLookup = @{
  "P1" = "P1 Topic"; "P2" = "P2 Proposal"; "P3" = "P3 Design"; "P4" = "P4 Implementation"
  "P5" = "P5 Testing"; "P6" = "P6 Thesis Report"; "P7" = "P7 Defense"
}
$workstreamLookup = @{
  "BE-01" = "Backend"; "BE-02" = "Database"; "BE-03" = "Security"; "BE-04" = "Database"
  "BE-05" = "OCR & AI"; "BE-06" = "OCR & AI"; "BE-07" = "Backend"; "BE-08" = "Backend"
  "BE-09" = "DevOps"; "BE-10" = "Testing & QA"
}
$added = 0
$skipped = 0
foreach ($issue in $issues) {
  if ($existingUrls.ContainsKey([string]$issue.url)) {
    Write-Host "Already in project (preserving edited fields): #$($issue.number)"
    $skipped++
    continue
  }
  if ($WhatIfPreference) { Write-Host "[DRYRUN] Would add issue #$($issue.number) $($issue.title)"; $added++; continue }

  $newItem = Invoke-Gh @("project", "item-add", "$number", "--owner", $Owner, "--url", $issue.url, "--format", "json") | Out-String | ConvertFrom-Json
  $existingUrls[[string]$issue.url] = $true
  $added++
  $itemId = $newItem.id

  function Set-ItemField {
    [CmdletBinding(SupportsShouldProcess)]
    param([string]$ItemId, [string]$FieldName, [string]$TextValue, [string]$NumberValue)
    $f = Get-FieldByName -Name $FieldName
    if (-not $f) { Write-Host "Field missing, skipped: $FieldName" -ForegroundColor Yellow; return }
    $base = @("project", "item-edit", "--id", $ItemId, "--field-id", $f.id, "--project-id", $project.id)
    switch (Get-FieldKind $f) {
      "NUMBER" { if ($NumberValue) { $null = Invoke-Gh ($base + @("--number", $NumberValue)) } }
      "DATE" { break }
      "SINGLE_SELECT" {
        if ($TextValue) {
          $opt = @($f.options | Where-Object { $_.name -eq $TextValue } | Select-Object -First 1)
          if ($opt) { $null = Invoke-Gh ($base + @("--single-select-option-id", $opt.id)) }
          else { Write-Host "Option '$TextValue' not found on field '$FieldName'; left unassigned" -ForegroundColor Yellow }
        }
      }
      default { if ($TextValue) { $null = Invoke-Gh ($base + @("--text", $TextValue)) } }
    }
  }

  $phaseCode = [regex]::Match($issue.title, '^\[(P[1-7])\]').Groups[1].Value
  $phaseName = $phaseLookup[$phaseCode]
  if ($issue.title -match '^\[BACKEND\]') { $phaseName = "P4 Implementation" }
  if ($phaseName) { Set-ItemField -ItemId $itemId -FieldName "Phase" -TextValue $phaseName }

  $weekMatch = [regex]::Match($issue.title, '\[W(\d{2})\]')
  if ($weekMatch.Success) {
    Set-ItemField -ItemId $itemId -FieldName "Week" -TextValue ("W" + $weekMatch.Groups[1].Value)
  }

  $suggestedOwner = Get-SuggestedOwner -Body ([string]$issue.body)
  if ($suggestedOwner) { Set-ItemField -ItemId $itemId -FieldName "Suggested Owner" -TextValue $suggestedOwner }

  $moduleMatch = [regex]::Match($issue.title, '\[(BE-\d{2})\]')
  $workstream = ""
  if ($moduleMatch.Success) { $workstream = $workstreamLookup[$moduleMatch.Groups[1].Value] }
  elseif ($issue.title -match '^\[P[1-7]\]') { $workstream = "Thesis & Documentation" }
  if ($workstream) { Set-ItemField -ItemId $itemId -FieldName "Workstream" -TextValue $workstream }

  Write-Host "Added issue #$($issue.number)"
}

# ---------------------------------------------------------------- pull requests
Write-Host "Fetching pull requests..." -ForegroundColor Cyan
$prs = Invoke-Gh @("pr", "list", "--repo", $Repo, "--state", "open", "--limit", "100", "--json", "number,title,url") | Out-String | ConvertFrom-Json
$prs = @($prs)
$prAdded = 0
foreach ($pr in $prs) {
  if ($existingUrls.ContainsKey([string]$pr.url)) {
    Write-Host "PR already in project: #$($pr.number)"
    continue
  }
  if ($WhatIfPreference) { Write-Host "[DRYRUN] Would add PR #$($pr.number) $($pr.title) with Status = In Review"; $prAdded++; continue }
  $newPrItem = Invoke-Gh @("project", "item-add", "$number", "--owner", $Owner, "--url", $pr.url, "--format", "json") | Out-String | ConvertFrom-Json
  $existingUrls[[string]$pr.url] = $true
  $prAdded++
  $statusField = Get-FieldByName -Name "Status"
  if ($statusField) {
    $inReview = @($statusField.options | Where-Object { $_.name -eq "In Review" } | Select-Object -First 1)
    if ($inReview) {
      $null = Invoke-Gh @("project", "item-edit", "--id", $newPrItem.id, "--field-id", $statusField.id, "--project-id", $project.id, "--single-select-option-id", $inReview.id)
    }
  }
  Write-Host "Added PR #$($pr.number) with Status = In Review"
}

# ---------------------------------------------------------------- summary
if ($WhatIfPreference) {
  Write-Host ""
  Write-Host "Dry run complete. No changes were made." -ForegroundColor Green
  exit 0
}
$final = Invoke-Gh @("project", "item-list", "$number", "--owner", $Owner, "--limit", "300", "--format", "json") | Out-String | ConvertFrom-Json
Write-Host ""
Write-Host "Done. GitHub Project #$number" -ForegroundColor Green
Write-Host "Eligible open issues found: $($issues.Count); added: $added; already imported (skipped): $skipped"
Write-Host "Open pull requests: $($prs.Count); newly added: $prAdded (merged PRs are not marked Done automatically)"
Write-Host "Total project items: $(@($final.items).Count)"
Write-Host "Views (Table/Board/Roadmap) cannot be created via the API - configure them once in the UI, see project-management/README.md."
Write-Host "Visit https://github.com/users/$Owner/projects/$number"
Write-Host "Rerun this script any time; it reuses the project, fields and existing items."
