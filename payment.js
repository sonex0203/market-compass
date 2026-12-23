"use strict";
/* 결제 모듈 — PG 연동 지점 분리
   TOSS_SECRET_KEY가 있으면 토스페이먼츠 결제 승인 API를 호출하고,
   없으면 테스트(모의 승인) 모드로 동작해 전체 흐름을 검증할 수 있습니다.
   실제 키는 환경변수로만 주입하세요. 코드에 하드코딩 금지. */
const crypto = require("crypto");

function createPaymentGateway(env){
  const secretKey = (env && env.TOSS_SECRET_KEY) || "";
  const clientKey = (env && env.TOSS_CLIENT_KEY) || "";
  const mode = secretKey ? "toss" : "test";
  return {
    mode,
    /* 프론트 결제위젯 초기화용 공개 설정 (시크릿 키는 절대 내려보내지 않음) */
    publicConfig(){ return { mode, clientKey: mode === "toss" ? clientKey : null }; },

    /* 결제 승인. amount는 서버가 주문 금액과 대조한 뒤 넘긴 값이어야 합니다.
       반환: { ok, paymentKey, method, approvedAt, raw } / 실패 시 throw */
    async confirm({ paymentKey, orderId, amount }){
      if (mode === "test"){
        if (!paymentKey || !String(paymentKey).startsWith("test_"))
          throw Object.assign(new Error("테스트 결제 키가 올바르지 않습니다."), { status: 400 });
        return { ok: true, paymentKey, method: "테스트 결제",
                 approvedAt: new Date().toISOString(), raw: { status: "DONE", test: true } };
      }
      const auth = Buffer.from(secretKey + ":").toString("base64");
      const res = await fetch("https://api.tosspayments.com/v1/payments/confirm", {
        method: "POST",
        headers: { Authorization: "Basic " + auth, "Content-Type": "application/json" },
        body: JSON.stringify({ paymentKey, orderId, amount }),
        signal: AbortSignal.timeout(10000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok)
        throw Object.assign(
          new Error(data.message || "결제 승인에 실패했습니다."),
          { status: 402, code: data.code || "PAYMENT_CONFIRM_FAILED" });
      if (data.orderId !== orderId || Number(data.totalAmount) !== Number(amount))
        throw Object.assign(new Error("결제 금액이 주문 금액과 일치하지 않습니다."), { status: 400 });
      return { ok: true, paymentKey: data.paymentKey, method: data.method || "",
               approvedAt: data.approvedAt || new Date().toISOString(),
               raw: { status: data.status, receiptUrl: data.receipt && data.receipt.url } };
    },
    newTestPaymentKey(){ return "test_" + crypto.randomBytes(12).toString("hex"); },
  };
}

module.exports = { createPaymentGateway };
