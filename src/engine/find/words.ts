// The words that tell what a field is for, in the languages of this app.
export const signs = /signature|\bsigned\b|\bsign here|unterschrift|unterzeichn|\bfirma (?:del|de|della|autor|y|e )|\bfirma\b(?!\s*(?:name|ltd|gmbh))|assinatura|handtekening|podpis|подпись|підпис|imza|tanda ?tangan|chữ ký|توقيع|دستخط|हस्ताक्षर|স্বাক্ষর|署名|サイン|서명|签名|签字|簽名/i;
/** In German, "Firma" is a company. */
export const german = /\b(?:und|der|die|das|Straße|Vorname|Nachname|Datum|Unterschrift|Anschrift)\b/;
export const yes = /^(?:yes|y|ja|oui|sí|si|sì|sim|tak|да|так|evet|نعم|ہاں|हाँ|हां|হ্যাঁ|ya|có|はい|예|是)$/i;
export const no = /^(?:no|n|nein|non|não|nee|nie|нет|ні|hayır|لا|نہیں|नहीं|না|tidak|không|いいえ|아니요|아니오|否)$/i;
/** The third column beside Yes and No. */
export const neither =
  /^(?:n[/.]?\s?a\.?|not applicable|maybe|partly|unknown|unsure|don['’]t know|entfällt|k\.\s?a\.?|teilweise|weiß nicht|s[/.]\s?o\.?|sans objet|en partie|no (?:aplica|procede|sé)|non (?:applicabile|so)|não (?:se aplica|sei)|n\.?\s?v\.?\s?t\.?|weet niet|n[/.]\s?d\.?|nie (?:dotyczy|wiem)|н\/п|не (?:применимо|знаю|застосовується)|uygulanamaz|bilmiyorum|tidak (?:berlaku|tahu)|không áp dụng|該当なし|対象外|해당 ?없음|不适用|不適用|لا ينطبق|लागू नहीं|প্রযোজ্য নয়)$/i;
/** Units and currencies stand in front of a box without saying what it is for. */
export const unit = /^(?:[€$£¥₹₺₽₴₫₩৳%°]|EUR|USD|GBP|CHF|PLN|CZK|SEK|NOK|DKK|HUF|RON|TRY|RUB|UAH|INR|PKR|BDT|IDR|VND|JPY|CNY|KRW|BRL|MXN|CAD|AUD|kg|km|cm|mm|m²|m|l|h|hrs?|Std\.?)$/;
const needed = /\*|\((?:required|obligatoire|obligatorio|obbligatorio|obrigatório|pflichtfeld|erforderlich|verplicht|wymagane|обязательно|обов['’]язково|zorunlu)\)/i;
export const isNeeded = (text: string) => needed.test(text);

/** Turns the text beside a field into its name: "2. Your name: *" becomes "Your name". */
export function nameFrom(text: string): string {
  return text
    .replace(needed, " ")
    .replace(/[_…]+|\.{3,}/g, " ")
    .replace(/^\s*(?:\(?\d{1,3}(?:\.\d{1,2})*[.)]|\(?[a-z]\)|[•▪■▸–-])\s+/i, "")
    .replace(/\s+/g, " ")
    .replace(/[\s:：;,.–-]+$/u, "")
    .replace(/^[\s:：;,.–-]+/u, "")
    .trim()
    .slice(0, 90)
    .trim();
}
