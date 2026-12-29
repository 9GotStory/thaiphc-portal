import { MAX_VOLUNTEER_SEARCH_LENGTH } from "../../shared/contracts.ts";
import { PortalApiError } from "../api/portal-api-client.ts";
import { formatBangkokRetryTime } from "./formatters.ts";

export interface LocalizedErrorAdvice {
  titleTh: string;
  guidanceTh: string;
  rawCode: string | null;
  requiresReauth: boolean;
}

/** `guidanceTh` is null when the title already says what to do next. */
export interface PortalErrorAlertAdvice extends Omit<LocalizedErrorAdvice, "guidanceTh"> {
  guidanceTh: string | null;
  detailMessage?: string | null;
}

const KNOWN_ERROR_MAP: ReadonlyArray<{
  match: RegExp;
  titleTh: string;
  guidanceTh: string;
}> = [
  {
    match: /^(HTTP_50[0234]|UPSTREAM_UNAVAILABLE|UPSTREAM_5XX|UNAVAILABLE|INTERNAL_ERROR)$/i,
    titleTh: "ระบบต้นทางหรือบริการพอร์ทัลไม่ตอบสนองชั่วคราว",
    guidanceTh: "รอสักครู่แล้วกดลองใหม่อีกครั้ง หากยังพบปัญหาให้แจ้งผู้ดูแลระบบ",
  },
  {
    match: /^(TIMEOUT|UPSTREAM_TIMEOUT|ABORTED|ETIMEDOUT)$/i,
    titleTh: "การเชื่อมต่อระบบต้นทาง ThaiPHC ใช้เวลานานเกินกำหนด",
    guidanceTh: "กดลองใหม่เฉพาะรายการที่ล้มเหลว หรือลองอีกครั้งเมื่อเครือข่ายเสถียร",
  },
  {
    match: /^RESPONSE_TOO_LARGE$/i,
    titleTh: "ระบบต้นทาง ThaiPHC ส่งข้อมูลกลับมามากเกินกำหนด",
    guidanceTh: "กดลองใหม่เฉพาะรายการที่ล้มเหลว หากยังพบปัญหาให้แจ้งผู้ดูแลระบบ",
  },
  {
    match: /^(HTTP_401|HTTP_403|UPSTREAM_AUTH_FAILED|THAIPHC_AUTH_FAILED|UNAUTHORIZED)$/i,
    titleTh: "ไม่สามารถยืนยันตัวตนกับระบบต้นทาง ThaiPHC ได้",
    guidanceTh: "แจ้งผู้ดูแลระบบตรวจสอบบัญชีเชื่อมต่อ ThaiPHC แล้วเริ่มรอบซิงก์ใหม่",
  },
  {
    match: /^(MISSING_ACCESS_JWT|INVALID_ACCESS_JWT)$/i,
    titleTh: "เซสชัน Cloudflare Access หมดอายุ",
    guidanceTh: "กดเข้าสู่ระบบผ่าน Cloudflare Access อีกครั้งเพื่อรับรหัส Email OTP ใหม่",
  },
  {
    match: /^ACCESS_DENIED$/i,
    titleTh: "บัญชีอีเมลนี้ยังไม่ได้รับสิทธิ์เข้าใช้งาน",
    guidanceTh: "สลับไปใช้บัญชีเจ้าหน้าที่ สสอ. ที่ได้รับอนุญาต หรือติดต่อผู้ดูแลระบบ สสอ.สอง",
  },
  {
    match: /^(HTTP_404|NOT_FOUND|PROFILE_NOT_FOUND)$/i,
    titleTh: "ไม่พบระเบียน อสม. รายนี้ในระบบต้นทาง ThaiPHC",
    guidanceTh: "ตรวจสอบสถานะอาสาสมัครในระบบ ThaiPHC โดยตรง หรือรันรอบซิงก์ใหม่",
  },
  {
    match: /^(HTTP_429|RATE_LIMITED)$/i,
    titleTh: "ส่งคำขอไปยังระบบต้นทาง ThaiPHC ถี่เกินกำหนด",
    guidanceTh: "พัก 2–3 นาที แล้วกดทำต่อหรือลองใหม่เฉพาะรายการที่ล้มเหลว",
  },
  {
    match: /^SEARCH_TEXT_TOO_LONG$/i,
    titleTh: `คำค้นหายาวเกิน ${MAX_VOLUNTEER_SEARCH_LENGTH} ตัวอักษร`,
    guidanceTh: "ลดคำค้นหาให้สั้นลง ระบบจะค้นหาใหม่ให้อัตโนมัติ",
  },
  {
    match: /^(INVALID_VILLAGE|INVALID_HEALTH_SERVICE)$/i,
    titleTh: "รหัสหมู่บ้านหรือหน่วยบริการไม่ถูกต้อง",
    guidanceTh: "ล้างตัวกรอง แล้วเลือกหมู่ที่หรือหน่วยบริการจากรายการอีกครั้ง",
  },
  {
    match: /^VOLUNTEER_NOT_RETIRED$/i,
    titleTh: "อสม. คนนี้ไม่ได้อยู่ในสถานะพ้นสภาพแล้ว",
    guidanceTh: "ปิดหน้าต่างนี้ แล้วเปิดรายละเอียดใหม่เพื่อดูสถานะล่าสุด",
  },
  {
    match: /^SYNC_ALREADY_RUNNING$/i,
    titleTh: "มีเจ้าหน้าที่อีกท่านกำลังซิงก์ข้อมูลอยู่",
    guidanceTh: "รอให้รอบปัจจุบันเสร็จสิ้นหรือพัก แล้วกดรีเฟรชสถานะ",
  },
  {
    match: /^SYNC_PLAN_NOT_READY$/i,
    titleTh: "รอบซิงก์นี้ยังเตรียมคิวไม่เสร็จ",
    guidanceTh: "รอสักครู่ แล้วกดทำต่อ (Resume) อีกครั้ง",
  },
  {
    match: /^SYNC_PLAN_EXPIRED$/i,
    titleTh: "รอบซิงก์นี้ถูกยุติ เพราะเตรียมคิวไม่เสร็จในเวลาที่กำหนด",
    guidanceTh: "เริ่มรอบซิงก์ใหม่",
  },
  {
    match: /^(SYNC_EXECUTION_ERROR|NETWORK_ERROR|FETCH_ERROR)$/i,
    titleTh: "การเชื่อมต่อระหว่างการซิงก์ขัดข้อง",
    guidanceTh: "ตรวจสอบอินเทอร์เน็ตแล้วกดทำต่อ (Resume) เพื่อซิงก์ต่อจากรายการที่ค้าง",
  },
];

export function describePortalError(
  code: string | null | undefined,
  fallbackMessage?: string | null,
): LocalizedErrorAdvice {
  const normalizedCode = code?.trim() || null;
  const requiresReauth =
    normalizedCode !== null && /^(MISSING_ACCESS_JWT|INVALID_ACCESS_JWT)$/i.test(normalizedCode);
  if (normalizedCode) {
    const matched = KNOWN_ERROR_MAP.find((entry) => entry.match.test(normalizedCode));
    if (matched) {
      return {
        titleTh: matched.titleTh,
        guidanceTh: matched.guidanceTh,
        rawCode: normalizedCode,
        requiresReauth,
      };
    }
  }

  return {
    titleTh: fallbackMessage?.trim() || "ไม่สามารถดำเนินการได้ในขณะนี้",
    guidanceTh: "ตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง หากยังพบปัญหาให้แจ้งผู้ดูแลระบบ",
    rawCode: normalizedCode,
    requiresReauth,
  };
}

export function describePortalUnknownError(
  error: unknown,
  fallbackMessage?: string | null,
): PortalErrorAlertAdvice {
  if (
    error instanceof PortalApiError &&
    error.code === "ACTION_LIMIT_REACHED" &&
    error.retryAtUtc
  ) {
    return {
      // The wording the Product Owner approved, so nothing is added to it.
      titleTh: `ใช้ครบจำนวนที่กำหนดแล้ว ลองใหม่ได้${formatBangkokRetryTime(error.retryAtUtc)}`,
      guidanceTh: null,
      rawCode: error.code,
      requiresReauth: false,
      detailMessage: null,
    };
  }
  const isApiError = error instanceof PortalApiError;
  const effectiveCode =
    isApiError && error.status === 401 && /^HTTP_401$/i.test(error.code)
      ? "MISSING_ACCESS_JWT"
      : isApiError && error.status === 403 && /^HTTP_403$/i.test(error.code)
        ? "ACCESS_DENIED"
        : isApiError
          ? error.code
          : undefined;
  const rawMessage = error instanceof Error ? error.message.trim() : "";
  const advice = describePortalError(effectiveCode, rawMessage || fallbackMessage);
  const requiresReauth = advice.requiresReauth || (isApiError && error.status === 401);
  const detailMessage = rawMessage && rawMessage !== advice.titleTh ? rawMessage : null;
  return { ...advice, requiresReauth, detailMessage };
}
