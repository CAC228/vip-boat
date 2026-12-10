import type { Language } from "./locale";

export const pastRentalDateText = {
  ru: "Дата рейса уже прошла. Выберите сегодняшнюю или будущую дату.",
  en: "The departure date has passed. Choose today or a future date.",
  zh: "出航日期已过，请选择今天或之后的日期。",
} as const;

export const consentDocuments = [
  ["privacy", "/privacy-policy"],
  ["terms", "/order-terms"],
  ["data", "/data-consent"],
] as const;

export const enquiryText = {
  ru: { send: "Отправить заявку", sending: "Отправляем…", failure: "Заявка не сохранена. Проверьте поля и попробуйте ещё раз.", title: "Спасибо за заявку", received: "Заявка принята. Мы свяжемся с вами по указанным контактам.", consent: ["Я ознакомился с политикой конфиденциальности", "Я согласен с условиями заказа", "Я даю согласие на обработку персональных данных"] },
  en: { send: "Send enquiry", sending: "Sending…", failure: "Your enquiry could not be saved. Check the fields and try again.", title: "Thank you for your enquiry", received: "We received your enquiry and will use the details you provided to get in touch.", consent: ["I have read the privacy policy", "I agree to the booking terms", "I consent to the processing of my personal data"] },
  zh: { send: "发送咨询", sending: "正在发送…", failure: "未能保存咨询。请检查填写内容后重试。", title: "感谢您的咨询", received: "我们已收到您的咨询，将通过您提供的方式联系您。", consent: ["我已阅读隐私政策", "我同意预订条款", "我同意处理我的个人数据"] },
} satisfies Record<Language, { send: string; sending: string; failure: string; title: string; received: string; consent: [string, string, string] }>;
