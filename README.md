# ThaiPHC Portal (`thaiphc-portal`)

เว็บพอร์ทัลตรวจสอบคุณภาพข้อมูลอาสาสมัครสาธารณสุขประจำหมู่บ้าน (อสม.) สำหรับ **สำนักงานสาธารณสุขอำเภอสอง (สสอ.สอง)** จังหวัดแพร่ ครอบคลุมข้อมูล `Volunteer Profile` ครบทั้ง 6 ส่วน โดยซิงก์ข้อมูลแบบอ่านอย่างเดียว (Read-Only) จากระบบต้นทาง `ThaiPHC` มาจัดเก็บบน **Cloudflare Workers + Cloudflare D1**

- **ขอบเขตพื้นที่ (`Geographic Scope (54 / 5406)`):** จังหวัดแพร่ (`54`) / อำเภอสอง (`5406`) — 8 ตำบล (`540601`–`540608`: บ้านหนุน, บ้านกลาง, ห้วยหม้าย, ทุ่งน้าว, หัวเมือง, สะเอียบ, แดนชุมพล, เตาปูน) และ 85 หมู่บ้าน
- **กลุ่มผู้ใช้งาน:** เจ้าหน้าที่ สสอ.สอง (`District Operator`) ที่ได้รับอนุญาตผ่าน Cloudflare Access Email OTP
- **การแยกโปรเจกต์ (`ADR-0001`):** แยกอิสระจาก `thaiphc-data-connector` (Google Apps Script + Google Sheets) อย่างสมบูรณ์

---

## ความสามารถหลัก (Key Features)

### 1. แดชบอร์ดคุณภาพข้อมูล (Quality Dashboard)

- แสดง KPI ระดับอำเภอ: อสม. ปฏิบัติงาน (`ACTIVE`), ข้อมูลสมบูรณ์ (`CLEAN`), พบข้อบกพร่องรุนแรง (`CRITICAL`), พบข้อควรตรวจสอบ (`WARNING`), และไม่พบในระบบต้นทาง (`MISSING_IN_SOURCE`) โดยไม่รวมผู้ที่พ้นสภาพ (`RETIRED`)
- กราฟสรุปฟิลด์ที่ขาดหรือผิดรูปแบบมากที่สุด (Top Missing Fields)
- ตารางสรุปแยกตาม **8 ตำบล** และ **หน่วยบริการ (รพ.สต.)** (จัดกลุ่มผู้ที่ยังไม่ระบุหน่วยบริการไว้บนสุด) พร้อมคลิก Drill-down ไปยังรายการ อสม. ที่กรองแล้วได้ทันที

### 2. ตรวจสอบรายชื่อ อสม. และโปรไฟล์ 6 ส่วน (Volunteer Audit Workspace)

- **ตัวกรองหลายมิติ & ค้นหา:** กรองร่วมกันได้ทั้งตำบล, หมู่บ้าน, หน่วยบริการ, ระดับความรุนแรง (`CRITICAL` / `WARNING`), รหัส `Quality Rule`, สถานะ `Missing in Source` หรือพ้นสภาพ (`Retired`), สิทธิรับค่าป่วยการ, การมี `Tracking Note` และคำค้นหา พร้อมแบ่งหน้าฝั่งเซิร์ฟเวอร์
- **Drawer โปรไฟล์ครบ 6 แท็บ:** แสดงข้อมูล `Volunteer Profile` ครบทั้ง 6 ส่วน (ข้อมูลทั่วไป/ที่อยู่/คู่สมรส/บุตร, ตำแหน่งทางการ, ความชำนาญพิเศษ, ตำแหน่งชมรม อสม., ประวัติการอบรม/e-Learning และข้อมูลสิทธิรับค่าป่วยการ/บัญชีธนาคาร) พร้อมแปลรหัสอ้างอิงจาก `Profile Lookup` 11 ตาราง และไฮไลต์ `Quality Defect` รายฟิลด์
- **ปกปิดข้อมูลส่วนบุคคลโดยค่าเริ่มต้น & Audit Log:** ปกปิดเลขบัตรประชาชน (`1-5406-xxxxx-xx-x`) และเลขบัญชีธนาคารเป็นค่าเริ่มต้น สามารถกด **แสดงข้อมูลเต็ม** เฉพาะรายคนได้ โดยระบบจะบันทึก `PII_REVEAL` ลง `audit_logs` และซ่อนกลับอัตโนมัติเมื่อปิด Drawer
- **จำกัดจำนวนครั้งต่อเจ้าหน้าที่:** แสดงข้อมูลเต็มได้ 60 ครั้งต่อชั่วโมง และ `Full Audit Export` ได้ 10 ครั้งต่อ 24 ชั่วโมง เมื่อครบแล้วระบบตอบ `429` พร้อมเวลาที่ลองใหม่ได้ ส่วนการดูรายชื่อ ค้นหา และ `Safe Handoff Export` ยังใช้ได้ตามปกติ
- **ขอบเขตการป้องกัน Audit Log:** ฐานข้อมูลปฏิเสธการแก้ไขและลบแถวใน `audit_logs` เพื่อป้องกันข้อผิดพลาดของโปรแกรมและของผู้ปฏิบัติงาน แต่**ไม่ได้**ป้องกันผู้ดูแลบัญชี Cloudflare ซึ่งยังถอดการป้องกันนี้ได้ ([ADR-0005](./docs/adr/0005-audit-log-integrity-boundary.md))
- **`Tracking Note` ภายใน สสอ.:** บันทึกสถานะและหมายเหตุการติดตามแก้ไขข้อมูลกับ รพ.สต. แยกเก็บเฉพาะในพอร์ทัล ไม่ถูกเขียนทับจากการซิงก์ครั้งถัดไป และไม่มีการส่งข้อมูลกลับไปยัง `ThaiPHC` เมื่อมีผู้แก้ไข ระบบเก็บข้อความ สถานะ ผู้บันทึก และเวลาของฉบับก่อนหน้าไว้เสมอ

### 3. กฎตรวจสอบคุณภาพข้อมูล 27 ข้อ (`Quality Rule`)

ประเมินคุณภาพข้อมูลโดยอัตโนมัติในทุกรอบการซิงก์ และเปลี่ยนสถานะ `Quality Defect` จาก `OPEN` เป็น `RESOLVED` อัตโนมัติเมื่อระบบต้นทางได้รับการแก้ไขแล้ว ยกเว้นผู้ที่พ้นสภาพ (`Retired`) ซึ่งไม่ตรวจและแสดงเป็น `NOT_CHECKED`

- **`Critical` (22 กฎ):**
  - ข้อมูลพื้นฐาน: เลขบัตรประชาชน 13 หลัก (ตรวจ Mod-11 checksum), คำนำหน้า, ชื่อ, นามสกุล, เบอร์โทรศัพท์ไทย 9–10 หลัก (กันเบอร์หลอก/ซ้ำ), เพศ, วันเดือนปีเกิด (วันที่จริงและไม่เป็นอนาคต), สถานภาพสมรส, สถานะการเป็น อสม., อาชีพ, ระดับการศึกษา, หมู่เลือด, การใช้สมาร์ทโฟน
  - ที่อยู่และสังกัด: บ้านเลขที่, หมู่ที่, จังหวัด, อำเภอ, ตำบล, รหัสไปรษณีย์ 5 หลัก, สังกัดหน่วยบริการ
  - สิทธิค่าป่วยการ (เฉพาะผู้มีสิทธิ `osm_showbbody` เป็น `1` หรือ `2`): ธนาคาร และเลขบัญชีธนาคาร (กันค่าแทน/เลขซ้ำหลอก)
  - ตรวจจับค่าว่างและค่าแทน (Placeholder) เช่น `-`, `unknown`, `n/a`, `0000`, `ไม่มี`, `ไม่ระบุ`, `ไม่ทราบ`
- **`Warning` (5 กฎ):**
  - หมู่เลือดระบุเป็น `"other"`
  - สถานะ อสม. ไม่ใช่ `already_volunteer`
  - ระบุสถานภาพสมรสแต่ไม่พบข้อมูลคู่สมรส
  - ระบุจำนวนบุตรมากกว่า 0 แต่รายการบุตรว่างหรือไม่ตรงจำนวน
  - ไม่พบประวัติการอบรม

### 4. การซิงก์ข้อมูลแบบควบคุมเอง (`Manual Sync` — `ADR-0002`)

ออกแบบเป็นระบบ **2 ระยะแบบแบ่งชุด (Chunked Sync ทีละ 20 คน)** เพื่อให้ทำงานได้เสถียรภายใต้ข้อจำกัดของ Cloudflare Workers Free Plan (50 subrequests / 10 ms CPU ต่อการเรียก)

- **Phase 1 (`Plan`):** รีเฟรช `Profile Lookup` 11 ตาราง, ดึงดัชนี อสม. ทั้งอำเภอ, เทียบ `updatedAt` กับ D1, สร้าง `Sync Queue`, และทำเครื่องหมายผู้ที่หายไปจากต้นทางเป็น `Missing in Source` หรือ `Retired` ถ้า ThaiPHC แจ้งว่าพ้นสภาพ (ไม่ลบข้อมูลทิ้ง) รวมทั้งนำเข้าผู้ที่พ้นสภาพก่อนเริ่มใช้พอร์ทัลเป็น `Basic Record` (เฉพาะข้อมูลพื้นฐาน)
- **Phase 2 (`Step`):** ดึงรายละเอียด `Volunteer Profile` ทีละ 20 คน, เขียนลง D1 แบบ atomic batch, และประเมิน `Quality Rule` ทันที
- **3 `Sync Mode`:** `Incremental Sync` (เฉพาะรายใหม่/เปลี่ยนแปลง), `Subdistrict Refresh` (รีโหลดเฉพาะตำบลที่เลือก), และ `Full Refresh` (รีโหลดทั้งอำเภอพร้อมหน้าต่างยืนยัน)
- **ความทนทาน (Resilience):** รองรับ Pause/Resume, ดูรายการที่ล้มเหลวรายคนและกด `Retry Failed`, และมี Single Active Sync Lock ในระดับฐานข้อมูลป้องกันการซิงก์พร้อมกัน

### 5. ส่งออกไฟล์ Excel ฝั่งเบราว์เซอร์ 2 โหมดตามหลัก PDPA (`ADR-0003`)

สร้างไฟล์ `.xlsx` บนฝั่งเบราว์เซอร์ (`write-excel-file`) รักษาเลขนำหน้าศูนย์ (`0...`) เป็นข้อความ (`@`), ป้องกัน Spreadsheet Formula Injection (`=`, `+`, `-`, `@`), จัดเส้นตารางและตัดบรรทัดรายการฟิลด์ที่ขาดอัตโนมัติ พร้อมบันทึก `audit_logs`

- **`Safe Handoff Export` (สำหรับส่งต่อ รพ.สต.):** 1 ชีต (`รายชื่อแก้ไขข้อมูล_รพสต`) ปกปิดเลขบัตรประชาชน, ตัดข้อมูลบัญชีธนาคาร/คู่สมรส/บุตรออกทั้งหมด, แสดงรายการข้อบกพร่องภาษาไทยและ `Tracking Note` ล่าสุด (`EXPORT_SAFE`)
- **`Full Audit Export` (สำหรับ สสอ. ตรวจสอบภายใน):** ข้อมูลครบไม่ปกปิด เลือกได้ 2 รูปแบบ (`EXPORT_FULL`):
  - **8 ชีตแยกตาม 6 ส่วน:** `1_ข้อมูลหลัก_อสม`, `2_คู่สมรส`, `3_บุตร`, `4_ตำแหน่งทางการ`, `5_ความชำนาญพิเศษ`, `6_ตำแหน่งชมรม`, `7_การอบรม_eLearning`, `8_ข้อบกพร่องเปิดอยู่`
  - **1 ชีตสรุปรวม:** `ตรวจสอบฉบับเต็ม_สสอ`

---

## สถาปัตยกรรมและเทคโนโลยี (Architecture & Tech Stack)

```mermaid
flowchart LR
  Operator["District Operator (Browser)"]
  Access["Cloudflare Access (Email OTP)"]
  SPA["React SPA (Workers Static Assets)"]
  API["Hono API (Cloudflare Worker)"]
  D1[("Cloudflare D1 (SQLite)")]
  ThaiPHC["ThaiPHC API (Read-Only Egress)"]

  Operator --> Access --> SPA
  SPA -->|"HTTPS /api/* + Cf-Access-Jwt-Assertion"| API
  API <-->|"SQL / Atomic Batch"| D1
  API -->|"POST login/refresh & allowlisted GET"| ThaiPHC
```

| Layer          | Technology                                                                                         |
| -------------- | -------------------------------------------------------------------------------------------------- |
| Frontend       | React 19, TypeScript 5.9, Vite 8, Tailwind CSS v4, TanStack Query v5, Lucide Icons                 |
| Excel Export   | `write-excel-file` (Client-side `.xlsx` generation)                                                |
| Backend API    | Hono v4 on Cloudflare Workers (`worker/`)                                                          |
| Database       | Cloudflare D1 (SQLite) with forward-only SQL migrations (`migrations/`)                            |
| Authentication | Cloudflare Access Email OTP + RS256 JWKS verification via `jose`                                   |
| Testing        | Vitest 5 (Seam 1: Worker + Miniflare D1, Seam 2: React + Testing Library + `exceljs` verification) |
| Runtime        | Node.js 26 (`>=26 <27`), Wrangler 4                                                                |

### โครงสร้างฐานข้อมูล D1 (`migrations/`)

- `0001_init_audit_logs.sql` — `audit_logs` (`GATE0_PROBE`, `SYNC_START`, `SYNC_COMPLETE`, `PII_REVEAL`, `NOTE_UPSERT`, `EXPORT_SAFE`, `EXPORT_FULL`)
- `0002_sync_and_profiles.sql` — ตาราง `lookup_*` (11 ตาราง), ตารางโปรไฟล์ 6 ส่วน `osm_profiles` + 7 ตารางลูก (`osm_spouses`, `osm_children`, `osm_official_positions`, `osm_special_skills`, `osm_club_positions`, `osm_trainings`, `osm_elearning_courses`), และตารางซิงก์ (`sync_runs`, `sync_queue`, `sync_sessions`)
- `0003_quality_defects.sql` — `quality_defects` และดัชนีสำหรับการกรองและสรุปผล
- `0004_tracking_notes_and_audit_indexes.sql` — `tracking_notes` และดัชนีสำหรับการค้นหารายชื่อ อสม.
- `0005_protect_audit_logs.sql` — สร้าง `audit_logs` ใหม่หนึ่งครั้งโดยเก็บแถวเดิมครบ ปฏิเสธการแก้ไขและลบ และให้โค้ดเป็นผู้กำหนดประเภทเหตุการณ์ (ต้องสำรองข้อมูลก่อน ดู [Runbook](./docs/deployment-runbook.md) ข้อ 3.6)
- `0006_tracking_note_versions.sql` — `tracking_note_versions` เก็บทุกฉบับก่อนหน้าของ `Tracking Note` (ปฏิเสธการแก้ไขและลบ) และแยกผู้เขียนเดิมออกจากผู้แก้ไขล่าสุด
- `0007_volunteer_retirements.sql` — `volunteer_retirements` เก็บการพ้นสภาพแต่ละครั้ง และ `retirement_reasons` เก็บสาเหตุที่เจ้าหน้าที่บันทึกทุกฉบับ (ปฏิเสธการแก้ไขและลบ)
- `0008_basic_retired_records.sql` — `osm_profiles.is_basic_record` ระบุผู้ที่พ้นสภาพก่อนเริ่มใช้พอร์ทัล ซึ่งเก็บเฉพาะข้อมูลพื้นฐาน

### API Endpoints (`/api/*`)

ทุกเส้นทางใต้ `/api/*` บังคับผ่านการยืนยันตัวตน (Fail-Closed) และรับเฉพาะคำขอจากหน้าเว็บของพอร์ทัลเอง ส่วนเส้นทางที่อ่าน request body รับเฉพาะ `application/json`

| Method  | Path                                       | Description                                                                                |
| ------- | ------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `GET`   | `/api/me`                                  | ข้อมูลเซสชัน `District Operator` และสภาพแวดล้อมปัจจุบัน                                           |
| `GET`   | `/api/dashboard/summary`                   | สรุป KPI คุณภาพข้อมูล แยกตามตำบล หน่วยบริการ และฟิลด์ที่ขาด                                          |
| `GET`   | `/api/volunteers`                          | รายชื่อ อสม. แบบกรองหลายมิติและแบ่งหน้า (ปกปิด PII) พร้อมบันทึก `CITIZEN_ID_SEARCH`                  |
| `GET`   | `/api/volunteers/:osmId`                   | รายละเอียด `Volunteer Profile` ครบ 6 ส่วน (ปกปิด PII) พร้อมบันทึก `PROFILE_VIEW`                 |
| `POST`  | `/api/volunteers/:osmId/reveal`            | เปิดดู PII เฉพาะรายคนพร้อมบันทึก `PII_REVEAL`                                                   |
| `POST`  | `/api/volunteers/:osmId/notes`             | สร้าง `Tracking Note` ใหม่ (`NOTE_UPSERT`)                                                   |
| `PATCH` | `/api/volunteers/:osmId/notes/:noteId`     | แก้ไข `Tracking Note` ที่มีอยู่ (`NOTE_UPSERT`)                                                  |
| `POST`  | `/api/volunteers/:osmId/retirement-reason` | บันทึก `Retirement Reason` ของผู้ที่พ้นสภาพ (`RETIREMENT_REASON_RECORD`)                          |
| `POST`  | `/api/export/volunteers`                   | ดึงข้อมูลสำหรับสร้างไฟล์ Excel (`mode=safe` หรือ `mode=full`) พร้อมบันทึก Audit Log                  |
| `GET`   | `/api/sync/runs`                           | ประวัติการรัน `Manual Sync`                                                                   |
| `GET`   | `/api/sync/active`                         | ตรวจสอบสถานะการซิงก์ที่กำลังรัน/หยุดชั่วคราวอยู่                                                      |
| `POST`  | `/api/sync/plan`                           | เริ่มต้น Phase 1 (Plan + รีเฟรช 11 Lookups + สร้าง `Sync Queue`)                                |
| `POST`  | `/api/sync/:runId/step`                    | ประมวลผล Phase 2 ทีละชุด (20 คน/ครั้ง) — รอบที่พักอยู่จะทำต่อเมื่อส่ง `{"resume": true}` เท่านั้น          |
| `POST`  | `/api/sync/:runId/pause`                   | หยุดการซิงก์ชั่วคราวโดยคงคิวที่เหลือไว้ พร้อมบันทึก Audit Log                                           |
| `GET`   | `/api/sync/:runId/failures`                | ดูรายการ อสม. ที่ดึงข้อมูลไม่สำเร็จในรอบนั้น                                                         |
| `POST`  | `/api/sync/:runId/retry-failed`            | นำรายการที่ล้มเหลวกลับเข้าคิวเพื่อลองใหม่                                                           |
| `POST`  | `/api/gate0/probe`                         | ทดสอบการเชื่อมต่อต้นทางแบบ Read-Only (เปิดเฉพาะ `local`/`staging` และล็อก `403` ใน `production`) |

---

## ความปลอดภัยและความเป็นส่วนตัว (Security & PDPA)

- **Fail-Closed Edge Auth:** ตรวจสอบ `Cf-Access-Jwt-Assertion` (RS256) กับ JWKS และ `CF_ACCESS_AUD` ทุกคำขอ API; การจำลองตัวตนสำหรับเครื่องพัฒนา (`LOCAL_DEV_AUTH_ENABLED`) จะถูกปฏิเสธอัตโนมัติทันทีหาก `APP_ENV !== "local"` หรือโฮสต์ไม่ใช่ loopback
- **Same-Origin API:** ปฏิเสธคำขอ API ทุกชนิดที่มาจากเว็บไซต์อื่น รวมถึงการอ่านข้อมูลและเว็บไซต์ข้างเคียงใน `workers.dev` เดียวกัน (`403 CROSS_ORIGIN_REQUEST_REFUSED`) โดยไม่บันทึก Audit Log
- **Portal Page Headers:** หน้าเว็บของพอร์ทัลส่ง Content Security Policy (ห้ามเว็บไซต์อื่นฝังหน้าเว็บ และโหลดได้เฉพาะไฟล์ของพอร์ทัลกับ Google Fonts) พร้อม header ด้าน content type, referrer และ HSTS จาก `public/_headers`
- **Read-Only Upstream Boundary:** อนุญาตการเชื่อมต่อออกไปยัง `https://api-thaiphc.hss.moph.go.th` ด้วย `redirect: "manual"` เฉพาะ login/refresh และ GET endpoints ที่อยู่ใน allowlist เท่านั้น
- **Encrypted Ephemeral Sync Sessions:** ข้อมูลรับรอง ThaiPHC เก็บเป็น Cloudflare Worker Secrets เท่านั้น และโทเคนชั่วคราวระหว่างการซิงก์ใน `sync_sessions` ถูกเข้ารหัสด้วย AES-256-GCM (`SYNC_SESSION_ENC_KEY`) ผูกกับรอบซิงก์ของตัวเอง และลบทิ้งทันทีเมื่อรอบซิงก์จบหรือถูกพัก (การซิงก์ต่อจะเข้าสู่ระบบ ThaiPHC ใหม่)
- **Zero Browser Storage PII:** ไม่เก็บข้อมูลส่วนบุคคลหรือโทเคนใน `localStorage`, `sessionStorage`, หรือ cookies ของพอร์ทัล
- **Production Gate 0 Lockout:** ปิดการใช้งาน `/api/gate0/probe` (`GATE0_PROBE_ENABLED="false"`) และซ่อนจาก UI ในสภาพแวดล้อม Production

---

## โครงสร้างโปรเจกต์ (Project Structure)

```text
thaiphc-portal/
├── migrations/          # Forward-only D1 SQL migrations (0001–0008)
├── public/_headers      # Security headers for the portal pages (Cloudflare static assets)
├── shared/
│   ├── contracts.ts     # Shared TypeScript contracts, geographic scope, 27 Quality Rules
│   └── sensitive-numbers.ts # Finds citizen IDs and bank accounts typed into free text
├── worker/
│   ├── app.ts           # Hono API routes & middleware wiring
│   ├── auth/            # Cloudflare Access JWT verification & middleware
│   ├── audit/           # Audit log writer
│   ├── dashboard/       # District/subdistrict/health-service quality aggregations
│   ├── gate0/           # Staging/local read-only upstream egress probe
│   ├── http/            # Same-origin check, JSON bodies & API errors
│   ├── logging/         # The only entries the Worker writes to Workers Logs
│   ├── privacy/         # PII masking helpers
│   ├── quality/         # 27 Quality Rules evaluator & defect persistence
│   ├── sync/            # 2-phase chunked Manual Sync engine, normalizer, AES-256-GCM session crypto, run audit entries
│   ├── upstream/        # Allowlisted read-only ThaiPHC HTTP client
│   └── volunteers/      # Audit list filters, 6-section detail, reveal, notes, export payloads
├── src/
│   ├── api/             # PortalApiClient & mock client
│   ├── components/      # TopNavShell, QualityDashboard, VolunteerAuditWorkspace, Drawer, ManualSyncConsole, Export dialogs
│   └── lib/             # Client-side Excel exporter (write-excel-file), formatters, focus trap
├── tests/
│   ├── worker/          # Seam 1: Hono Worker + real Miniflare D1 migrations + mocked upstream fetch
│   └── web/             # Seam 2: React UI + PortalApiClient mock + real .xlsx verification
├── docs/                # ADRs, workspace screen specs (design/), agent workflow & metadata, SDLC workflow, deployment runbooks
├── GLOSSARY.md          # Domain language & terminology
└── wrangler.jsonc       # Cloudflare Workers & D1 config (production + staging)
```

---

## การติดตั้งและพัฒนาในเครื่อง (Local Development)

### ข้อกำหนดเบื้องต้น

- **Node.js 26** (`>=26 <27`) และ `npm`
- **Wrangler CLI** (ติดตั้งมาใน `devDependencies` แล้ว ใช้งานผ่าน `npx wrangler`)

### ขั้นตอนการรันในเครื่อง

1. ติดตั้ง dependencies:
   ```bash
   cd thaiphc-portal
   npm install
   ```
2. สร้างไฟล์ตัวแปรสภาพแวดล้อมสำหรับเครื่องพัฒนา (ห้าม commit ไฟล์ `.dev.vars`):
   ```bash
   cp .dev.vars.example .dev.vars
   ```
   ค่าเริ่มต้นใน `.dev.vars.example` จะเปิด `APP_ENV=local` และ `LOCAL_DEV_AUTH_ENABLED=true` เพื่อให้ทดสอบบน `localhost` ได้โดยไม่ต้องผ่าน Cloudflare Access (หากต้องการทดสอบ Gate 0 หรือซิงก์จริง ให้กรอก `THAIPHC_*` และ `SYNC_SESSION_ENC_KEY` เพิ่มใน `.dev.vars`)
3. รัน D1 migrations บนฐานข้อมูลจำลองในเครื่อง (Miniflare):
   ```bash
   npm run db:migrate:local
   ```
4. เปิด Worker API และ Vite Dev Server พร้อมกัน (คนละเทอร์มินัล):
   ```bash
   # Terminal 1: Hono Worker API (http://127.0.0.1:8787)
   npm run dev:worker

   # Terminal 2: React SPA (http://localhost:5173 — proxy /api ไปยัง :8787 อัตโนมัติ)
   npm run dev
   ```

### คำสั่งที่ใช้งานบ่อย (`npm scripts`)

| Command                                   | Description                                                              |
| ----------------------------------------- | ------------------------------------------------------------------------ |
| `npm run dev`                             | เปิด Vite dev server (`http://localhost:5173`)                            |
| `npm run dev:worker`                      | เปิด Cloudflare Worker + Local D1 (`http://127.0.0.1:8787`)               |
| `npm run check`                           | รันตรวจสอบครบชุด: `typecheck` + `lint` + `format:check` + `test` + `build` |
| `npm run test`                            | รัน Vitest ทั้งหมด (Worker + Web)                                           |
| `npm run test:worker`                     | รันชุดทดสอบ Seam 1 (Worker + Miniflare D1)                                 |
| `npm run test:web`                        | รันชุดทดสอบ Seam 2 (React UI + `.xlsx` export)                             |
| `npm run typecheck`                       | ตรวจสอบ TypeScript (`tsc -b --noEmit`)                                   |
| `npm run lint`                            | ตรวจสอบ ESLint                                                           |
| `npm run format` / `npm run format:check` | จัดรูปแบบ / ตรวจสอบรูปแบบด้วย Prettier                                       |
| `npm run db:migrate:local`                | รัน D1 migrations บนฐานข้อมูล local                                         |
| `npm run db:migrate:staging`              | รัน D1 migrations บน Staging D1 (remote)                                  |
| `npm run db:migrate:prod`                 | รัน D1 migrations บน Production D1 (remote)                               |
| `npm run deploy:staging`                  | Build และ Deploy ไปยัง Staging (`thaiphc-staging`)                        |
| `npm run deploy:prod`                     | Build และ Deploy ไปยัง Production (`thaiphc`)                             |

---

## สภาพแวดล้อมและการ Deploy (Environments & SDLC)

| Stage           | Worker / URL                                                  | D1 Database                    | `APP_ENV`    | `GATE0_PROBE_ENABLED` |
| --------------- | ------------------------------------------------------------- | ------------------------------ | ------------ | --------------------- |
| **Dev (Local)** | `http://localhost:5173` + `wrangler dev`                      | Local Miniflare D1             | `local`      | `true` (optional)     |
| **Staging**     | `thaiphc-staging` (`https://thaiphc-staging.9tk.workers.dev`) | `thaiphc-d1-portal-db-staging` | `staging`    | `true`                |
| **Production**  | `thaiphc` (`https://thaiphc.9tk.workers.dev`)                 | `thaiphc-portal-db-prod`       | `production` | `false` (hard-locked) |

### Secrets ที่ต้องตั้งค่าใน Staging และ Production

ตั้งค่าแยกกันระหว่าง Staging (`--env staging`) และ Production (`--env=""`) ผ่าน `npx wrangler secret put <KEY>` โดยห้ามใช้คีย์หรือ D1 ร่วมกัน:

- `CF_ACCESS_TEAM_DOMAIN` — URL ทีม Cloudflare Access (ขึ้นต้นด้วย `https://`)
- `CF_ACCESS_AUD` — Application Audience Tag แยกตามสภาพแวดล้อม
- `THAIPHC_USERNAME`, `THAIPHC_PASSWORD`, `THAIPHC_CLIENT_ID` — ข้อมูลรับรอง ThaiPHC
- `SYNC_SESSION_ENC_KEY` — คีย์สุ่มขนาด 32-byte Base64 สำหรับเข้ารหัส AES-256-GCM (สร้างด้วย `openssl rand -base64 32`) ค่ารูปแบบอื่นจะถูกปฏิเสธ จึงต้องตั้งคีย์ที่ถูกต้องก่อน deploy

### กระบวนการ Release (`dev` → `staging` → `production`)

1. พัฒนาและทดสอบบน branch (`feat/<slug>` หรือ `fix/<slug>`) และผ่าน `npm run check`
2. รัน `npm run db:migrate:staging` (หากมี migration ใหม่) แล้ว `npm run deploy:staging` เพื่อทำ UAT จริงบน Staging
3. เมื่อผ่าน UAT และได้รับ **การอนุมัติ Go-Live จากเจ้าหน้าที่ผู้รับผิดชอบอย่างเป็นทางการ** จึง merge เข้า `main`, รัน `npm run db:migrate:prod` (หากมี), รัน `npm run deploy:prod`, และติด SemVer tag (`vX.Y.Z`)

---

## เอกสารที่เกี่ยวข้อง (Documentation)

- [GLOSSARY.md](./GLOSSARY.md) — คำศัพท์โดเมนมาตรฐานของระบบ
- [PRODUCT.md](./PRODUCT.md) — เป้าหมายผลิตภัณฑ์ กลุ่มผู้ใช้งาน ความสามารถ และข้อจำกัดด้าน PDPA
- [DESIGN.md](./DESIGN.md) — ระบบออกแบบหน้าจอ (Open `DESIGN.md` Spec — "The Clinical Ledger") พร้อมสเปกรายหน้าภายใต้ [docs/design/](./docs/design/) ([quality-dashboard.md](./docs/design/quality-dashboard.md), [volunteer-audit.md](./docs/design/volunteer-audit.md), [manual-sync.md](./docs/design/manual-sync.md))
- [AGENTS.md](./AGENTS.md) — กฎกลางสำหรับ AI Coding Agents (Layer 2 SSOT — Claude Code, Codex CLI, Antigravity)
- [docs/agent-workflow.md](./docs/agent-workflow.md) — คู่มือเวิร์กโฟลว์การทำงานตามขนาดงานและ Frontend Design Overlay (Layer 3 Read-on-Demand)
- [docs/sdlc-workflow.md](./docs/sdlc-workflow.md) — กระบวนการ Promotion (`dev` → `staging` → `production`), UAT, Release และ Rollback
- [docs/deployment-runbook.md](./docs/deployment-runbook.md) — คู่มือการตั้งค่า D1, Cloudflare Access Email OTP, Secrets, UAT Checklist และการ Rollback
- [docs/gate0-staging-runbook.md](./docs/gate0-staging-runbook.md) — คู่มือการทดสอบ Gate 0 Egress Probe บน Staging
- Architecture Decision Records (ADRs):
  - [ADR-0001: Separate Cloudflare Workers + D1 Portal from GAS Sheet Connector](./docs/adr/0001-separate-cloudflare-d1-portal-from-gas-connector.md)
  - [ADR-0002: Two-Phase Chunked Manual Sync with Worker Secrets Authentication](./docs/adr/0002-chunked-manual-sync-and-worker-secrets-auth.md)
  - [ADR-0003: Cloudflare Access Email OTP and Dual-Mode PDPA Export](./docs/adr/0003-cloudflare-access-otp-and-dual-mode-pdpa-export.md)
  - [ADR-0004: Adopt Global-First Multi-Agent and Frontend Design Baseline](./docs/adr/0004-global-first-multi-agent-and-frontend-design-baseline.md)
  - [ADR-0005: Audit Log Integrity Boundary and One-Time Table Rebuild](./docs/adr/0005-audit-log-integrity-boundary.md)
