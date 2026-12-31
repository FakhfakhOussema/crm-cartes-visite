import { compactPhone, englishCompany, EXTRACTED_FIELDS } from "@/lib/extraction-shared";
import { compactWebsite } from "@/lib/website";

// Sorts the raw text of a card (read by the OCR) into contact fields, with simple rules and no AI.
// Less reliable than a model: the result always goes through the confirmation form.

const EMAIL = /[\w.+-]+\s?@\s?[\w-]+(?:\.[\w-]+)+/;
const WEBSITE = /(?:https?:\/\/|www\s?\.\s?)[^\s,;|]+/i;
const PHONE = /\+?\(?\d[\d\s().\-–—]{6,}\d/g;
const FAX_LABEL = /\b(?:fax|f)\s*[:.]?\s*$/i;
const OTHER_NUMBER_LABEL = /(?:qq|wechat|weixin|wecom|zip|postal|p\.?\s?o\.?\s?box|vat|siret|rc|mf)\s*[:.]?\s*$/i;
const COMPANY =
  /\b(?:co\s?[.,]{0,2}\s?,?\s?ltd|ltd|limited|inc|llc|corp(?:oration)?|company|group|factory|industr(?:y|ies|ial)\s+co|trading|sarl|suarl|sas|gmbh|s\.a\.?|société|ste)\b/i;
const POSITION =
  /\b(?:manager|director|sales|president|ceo|cto|cfo|founder|owner|engineer|assistant|executive|representative|consultant|merchandiser|secretary|directeur|directrice|gérante?|responsable|commerciale?|ingénieur)\b/i;
const ADDRESS_LABEL = /^\W*(?:add(?:ress)?|adresse|adr)\b\s*[:;.,]?\s*/i;
const ADDRESS =
  /\b(?:road|rd|street|st|avenue|ave|rue|route|boulevard|bd|building|floor|room|district|industr\w+ (?:park|zone|area)|zone|city|province|p\.?r\.?\s?china|china|tunisi[ae])\b/i;
const NAME = /^\p{Lu}[\p{L}'’.-]*(?:\s+\p{Lu}[\p{L}'’.-]*){1,2}$/u;

const digitsOf = (text) => text.replace(/\D/g, "");

function findPhones(lines) {
  const phones = [];
  for (const line of lines) {
    if (EMAIL.test(line) && !/\d{7}/.test(digitsOf(line.replace(EMAIL, "")))) continue;
    let faxLine = false;
    for (const match of line.replace(EMAIL, " ").matchAll(PHONE)) {
      const before = line.replace(EMAIL, " ").slice(0, match.index);
      const digits = digitsOf(match[0]);
      if (digits.length < 8 || digits.length > 16) continue;
      if (OTHER_NUMBER_LABEL.test(before)) continue;
      // "Tel/Fax: …" is kept, a number that is only a fax is not.
      faxLine = FAX_LABEL.test(before) && !/(?:tel|phone|mob)[^\d]*$/i.test(before);
      if (faxLine) continue;
      phones.push(match[0].trim());
    }
  }
  return [...new Set(phones)];
}

export function parseCardText(text) {
  const lines = String(text)
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => /[\p{L}\d]{2}/u.test(line));
  const data = Object.fromEntries(EXTRACTED_FIELDS.map((field) => [field, ""]));
  const used = new Set();
  const take = (index) => {
    used.add(index);
    return lines[index];
  };
  const find = (test) => lines.findIndex((line, index) => !used.has(index) && test(line));

  const emailLine = lines.find((line) => EMAIL.test(line));
  if (emailLine) data.email = emailLine.match(EMAIL)[0].replace(/\s/g, "").toLowerCase();

  const websiteLine = lines.map((line) => line.replace(EMAIL, " ")).find((line) => WEBSITE.test(line));
  if (websiteLine) data.website = compactWebsite(websiteLine.match(WEBSITE)[0]);

  data.phone = compactPhone(findPhones(lines).join(" / "));
  lines.forEach((line, index) => {
    if (EMAIL.test(line) || WEBSITE.test(line) || digitsOf(line).length >= 8) used.add(index);
  });

  const labelledAddress = lines.findIndex((line) => ADDRESS_LABEL.test(line));
  if (labelledAddress !== -1) data.address = take(labelledAddress).replace(ADDRESS_LABEL, "");

  const company = find((line) => COMPANY.test(line));
  if (company !== -1) data.company = englishCompany(take(company).replace(/^[^\p{L}\d]+/u, ""));

  if (!data.address) {
    const address = find((line) => ADDRESS.test(line) && (/\d/.test(line) || line.includes(",")));
    if (address !== -1) data.address = take(address);
  }

  const position = find((line) => POSITION.test(line) && line.length <= 50);
  if (position !== -1) data.position = take(position);

  const name = find((line) => NAME.test(line) && line.length <= 40);
  if (name !== -1) {
    const words = take(name).split(" ");
    data.lastName = words.pop();
    data.firstName = words.join(" ");
  }
  return data;
}
