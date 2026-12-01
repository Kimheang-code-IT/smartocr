#Requires -Version 5.1
<#
.SYNOPSIS
  Create or reuse SmartOCR Group 11 GitHub Projects and import 7 phase, 40 task and 10 backend issues.
.DESCRIPTION
  Run on your own Windows computer with GitHub CLI authenticated as Kimheang-code-IT.
  This script is resumable: it reuses the project, fields and existing issue items.
  It does not assign collaborators or change repository invitation permissions.
#>
param(
  [string]$Owner = "Kimheang-code-IT",
  [string]$Repo = "Kimheang-code-IT/smartocr",
  [string]$ProjectTitle = "SmartOCR — Group 11 Thesis Management"
)
$ErrorActionPreference = "Stop"
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
  throw "GitHub CLI (gh) is not installed. Install it with winget install --id GitHub.cli -e"
}
function Run-Gh {
  param([Parameter(Mandatory=$true)][string[]]$Arguments)
  $result = & gh @Arguments
  if ($LASTEXITCODE -ne 0) { throw "GitHub CLI failed: gh $($Arguments -join ' ')" }
  return $result
}
$null = Run-Gh @("auth","status")
Write-Host "Searching for existing GitHub Projects..." -ForegroundColor Cyan
$projects = Run-Gh @("project","list","--owner",$Owner,"--limit","100","--format","json") | ConvertFrom-Json
$project = @($projects.projects) | Where-Object { $_.title -eq $ProjectTitle } | Select-Object -First 1
if ($null -eq $project) {
  Write-Host "Creating private SmartOCR project..."
  $project = Run-Gh @("project","create","--owner",$Owner,"--title",$ProjectTitle,"--format","json") | ConvertFrom-Json
} else { Write-Host "Reusing project: $($project.title)" }
$number = [int]$project.number
if ($number -le 0) { throw "Project number not found. Check gh project list --owner $Owner" }
$null = Run-Gh @("project","edit","$number","--owner",$Owner,"--visibility","PRIVATE","--description","SmartOCR Group 11: 3-member OCR thesis, official AUB/FST seven-phase, 20-week roadmap, research, implementation, QA and defense.")
$null = Run-Gh @("project","link","$number","--owner",$Owner,"--repo",$Repo)
Write-Host "Project #$number linked to $Repo"
$fields = @(
  @{name="Phase";type="SINGLE_SELECT";opts="P1 Topic,P2 Proposal,P3 Design,P4 Implementation,P5 Testing,P6 Thesis Report,P7 Defense"},
  @{name="Priority";type="SINGLE_SELECT";opts="Critical,High,Medium,Low"},
  @{name="Workstream";type="TEXT"},
  @{name="Week";type="NUMBER"},
  @{name="Suggested Owner";type="TEXT"},
  @{name="Risk";type="SINGLE_SELECT";opts="High,Medium,Low"},
  @{name="Supervisor Review";type="SINGLE_SELECT";opts="Not Required,Pending,Changes Requested,Approved"},
  @{name="Start Date";type="DATE"},
  @{name="Due Date";type="DATE"},
  @{name="Estimated Hours";type="NUMBER"}
)
$existingFields = Run-Gh @("project","field-list","$number","--owner",$Owner,"--format","json") | ConvertFrom-Json
foreach ($field in $fields) {
  if (@($existingFields.fields | Where-Object { $_.name -eq $field.name }).Count -gt 0) {
    Write-Host "Field already exists: $($field.name)"
    continue
  }
  $args = @("project","field-create","$number","--owner",$Owner,"--name",$field.name,"--data-type",$field.type)
  if ($field.type -eq "SINGLE_SELECT") { $args += @("--single-select-options",$field.opts) }
  $null = Run-Gh $args
  Write-Host "Created field: $($field.name)"
}
$issues = Run-Gh @("issue","list","--repo",$Repo,"--state","open","--limit","200","--json","number,title,url,body") | ConvertFrom-Json
$issues = @($issues | Where-Object { $_.title -match '^\[(?:P[1-7]|BACKEND)\]' })
$itemsJson = Run-Gh @("project","item-list","$number","--owner",$Owner,"--limit","300","--format","json") | ConvertFrom-Json
$existingUrls = @{}
foreach ($item in @($itemsJson.items)) {
  if ($item.content.url) { $existingUrls[[string]$item.content.url] = $true }
}
$phaseLookup = @{
  P1="P1 Topic";P2="P2 Proposal";P3="P3 Design";P4="P4 Implementation"
  P5="P5 Testing";P6="P6 Thesis Report";P7="P7 Defense"
}
$added=0
foreach ($issue in $issues) {
  if ($existingUrls.ContainsKey([string]$issue.url)) {
    Write-Host "Already in project (preserving edited fields): #$($issue.number)"
    continue
  }
  $null = Run-Gh @("project","item-add","$number","--owner",$Owner,"--url",$issue.url)
  $existingUrls[[string]$issue.url] = $true
  $added++

  # Set initial metadata only on newly added items; never overwrite a teammate's updates.
  $phaseCode = [regex]::Match($issue.title,'^\[(P[1-7])\]').Groups[1].Value
  $phaseName = $phaseLookup[$phaseCode]
  if ($issue.title -match '^\[BACKEND\]') { $phaseName = "P4 Implementation" }
  if ($phaseName) {
    $null = Run-Gh @("project","item-edit","$number","--owner",$Owner,"--url",$issue.url,"--field","Phase","--value",$phaseName)
  }

  $weekMatch = [regex]::Match($issue.title,'\[W(\d{2})\]')
  if ($weekMatch.Success) {
    $null = Run-Gh @("project","item-edit","$number","--owner",$Owner,"--url",$issue.url,"--field","Week","--number",[string][int]$weekMatch.Groups[1].Value)
  }

  $ownerMatch = [regex]::Match([string]$issue.body,'(?m)^(?:\*\*Suggested role:\*\*|Suggested owner:|\*\*Lead:\*\*)\s*(.+)
$final = Run-Gh @("project","item-list","$number","--owner",$Owner,"--limit","300","--format","json") | ConvertFrom-Json
Write-Host ""
Write-Host "Done. GitHub Project #$number" -ForegroundColor Green
Write-Host "SmartOCR academic and backend issues found: $($issues.Count)"
Write-Host "New project items added: $added"
Write-Host "Total project items: $(@($final.items).Count)"
Write-Host "Visit https://github.com/users/$Owner/projects/$number"
Write-Host "Next: configure Table, Board and Roadmap views in the GitHub Projects UI; check project access separately."
)
  if ($ownerMatch.Success) {
    $ownerText = $ownerMatch.Groups[1].Value.Trim()
    $null = Run-Gh @("project","item-edit","$number","--owner",$Owner,"--url",$issue.url,"--field","Suggested Owner","--value",$ownerText)
  }
  $moduleMatch = [regex]::Match($issue.title,'\[(BE-\d{2})\]')
  if ($moduleMatch.Success) {
    $null = Run-Gh @("project","item-edit","$number","--owner",$Owner,"--url",$issue.url,"--field","Workstream","--value",$moduleMatch.Groups[1].Value)
  }
  Write-Host "Added issue #$($issue.number)"
}
$final = Run-Gh @("project","item-list","$number","--owner",$Owner,"--limit","300","--format","json") | ConvertFrom-Json
Write-Host ""
Write-Host "Done. GitHub Project #$number" -ForegroundColor Green
Write-Host "Existing SmartOCR phase issues found: $($issues.Count)"
Write-Host "New project items added: $added"
Write-Host "Total project items: $(@($final.items).Count)"
Write-Host "Visit https://github.com/users/$Owner/projects/$number"
Write-Host "Next: configure Table, Board and Roadmap views in the GitHub Projects UI; add members once invitations are accepted."
