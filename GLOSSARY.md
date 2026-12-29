# ThaiPHC Portal

Domain language for the Song district (`54 / 5406`) Village Health Volunteer (อสม.) data quality audit portal backed by authorized ThaiPHC Volunteer Profiles.

## Language

### Scope & Entities

**ThaiPHC**:
The authoritative Thai Primary Health Care information system for Village Health Volunteers (อสม.) and local health facilities, serving as the sole upstream source of truth.
_Avoid_: Source portal, upstream database, MOPH scraper

**Geographic Scope (`54 / 5406`)**:
The fixed administrative boundary covered by the portal: Phrae province (`54`) and Song district (`5406`), encompassing 8 subdistricts (`540601`–`540608`) and 85 villages.
_Avoid_: Area filter, region config

**Volunteer Profile**:
The complete six-section personal record of an active approved Village Health Volunteer (อสม.), covering general identity and locality, family (spouse and children), official positions, special skills, club positions, training and e-learning history, and allowance eligibility.
_Avoid_: OSM detail, volunteer dump, full row

**Profile Lookup**:
One of the eleven reference catalogs (geographic areas, health services, prefixes, occupations, education levels, banks, official positions, special skills, club positions, and training courses) used to interpret coded values inside a Volunteer Profile.
_Avoid_: Dropdown list, master table, static list

**District Operator**:
An authorized Song district public health officer (เจ้าหน้าที่ สสอ.) with full, equal permissions to inspect Volunteer Profiles, trigger Manual Sync runs, record Tracking Notes, and generate exports.
_Avoid_: Admin user, staff account, viewer

**Profile View**:
A District Operator opening one Volunteer Profile to read its six sections, recorded as an auditable access event even when citizen ID and bank account stay masked; reopening the same profile shortly afterwards counts as the same view.
_Avoid_: Page hit, detail fetch, PII reveal

### Synchronization

**Manual Sync**:
An operator-initiated, read-only synchronization cycle that retrieves current Volunteer Profiles and Profile Lookups from ThaiPHC into the portal without ever modifying upstream ThaiPHC records.
_Avoid_: Scheduled job, automated sync, bulk import

**Sync Mode**:
The scope selector for a Manual Sync run: `Incremental Sync` (new, unsynced, or changed Volunteer Profiles), `Subdistrict Refresh` (forced reload of one subdistrict), or `Full Refresh` (forced reload of all active approved volunteers in the district). Every mode also adds, within its area, the Retired volunteers whom the portal does not have yet.
_Avoid_: Sync type, crawl mode

**Sync Queue**:
The ordered per-volunteer work list belonging to a Manual Sync run, enabling resumable retrieval and targeted retry of individual volunteer fetch failures.
_Avoid_: Job list, task table, batch buffer

**Missing in Source**:
The preserved state of a previously synchronized Volunteer Profile that no longer appears in the active approved ThaiPHC population, and who is not Retired; surfaced for operator review and never deleted automatically.
_Avoid_: Deleted volunteer, orphaned row, stale record

**Retired** (พ้นสภาพ):
The state of a Volunteer Profile whom ThaiPHC has listed as no longer serving. A Manual Sync sets it, and ends it only when ThaiPHC lists the volunteer as active again; operators never do either. Left out of the volunteer list and the exports unless the operator filters for it, and never deleted automatically. Quality Rules do not apply to a Retired volunteer: earlier Quality Defects are kept but not shown, and count again after a return to active service.
_Avoid_: Inactive, departed, archived, Missing in Source

**Basic Record**:
A Retired volunteer who had left before the portal knew them, imported by a Manual Sync with basic data only: identity, area, health service, registration, positions, expertise and training. Everything else, such as bank, allowance, family, address, contact and other personal data, is dropped. A return to active service replaces it with a full Volunteer Profile.
_Avoid_: Partial profile, incomplete record, archive entry

**Retirement Reason**:
Why a Retired volunteer stopped serving, chosen by a District Operator from ThaiPHC's own seven reasons. Always optional, because ThaiPHC does not return it; stored solely within the portal, with every earlier value kept, and included in Full Audit Export only.
_Avoid_: Departure note, exit status

### Data Quality & Export

**Quality Rule**:
A formal completeness, format, or cross-section consistency requirement evaluated against a Volunteer Profile, classified as either `Critical` (missing, placeholder, or malformed required core or allowance-bank data) or `Warning` (cross-section inconsistency or missing training history).
_Avoid_: Validation error, lint rule, data check

**Quality Defect**:
A specific violation of a Quality Rule detected on a Volunteer Profile, automatically resolved when a subsequent Manual Sync confirms the upstream ThaiPHC record has been corrected.
_Avoid_: Bad row, broken record, data bug

**Tracking Note**:
An internal follow-up annotation recorded by a District Operator against a Volunteer Profile to coordinate corrections with local health facilities (รพ.สต.); stored solely within the portal and never pushed back to ThaiPHC. Any District Operator may revise it, and every earlier version is kept with its own author.
_Avoid_: Comment, ticket note, remark field

**Safe Handoff Export**:
A privacy-reduced workbook generated for subdistrict health facilities (รพ.สต.) that masks citizen IDs, omits bank and family details, masks citizen IDs and bank accounts written inside a Tracking Note, and lists each volunteer's open Quality Defects for upstream correction in ThaiPHC.
_Avoid_: Masked sheet, public export, sanitized dump

**Full Audit Export**:
An unmasked workbook generated strictly for District Operators containing complete Volunteer Profile fields across all six sections.
_Avoid_: Raw export, admin dump, full backup
