/**
 * Inline tugmalar uchun callback_data (Telegram limiti: 64 bayt).
 * id = MongoDB ObjectId (24 belgi).
 */
export const CB = {
  // umumiy (suhbat ichida)
  convCancel: 'c:cancel',
  convSkip: 'c:skip',
  convConfirm: 'c:ok',

  // mashinalar
  vehList: 'v:list',
  vehAdd: 'v:add',
  vehView: (id: string) => `v:view:${id}`,
  vehName: (id: string) => `v:name:${id}`,
  vehPlate: (id: string) => `v:plate:${id}`,
  vehOff: (id: string) => `v:off:${id}`,
  vehOffYes: (id: string) => `v:offy:${id}`,
  vehOn: (id: string) => `v:on:${id}`,

  // xodimlar
  empList: 'e:list',
  empPending: 'e:pend',
  empAdd: 'e:add',
  empView: (id: string) => `e:view:${id}`,
  empName: (id: string) => `e:name:${id}`,
  empPhone: (id: string) => `e:phone:${id}`,
  empVehicle: (id: string) => `e:dv:${id}`,
  empVehicleSet: (id: string, vehicleId: string) => `e:dvs:${id}:${vehicleId}`,
  empTemp: (id: string) => `e:tmp:${id}`,
  empInvite: (id: string) => `e:inv:${id}`,
  empOff: (id: string) => `e:off:${id}`,
  empOffYes: (id: string) => `e:offy:${id}`,
  empOn: (id: string) => `e:on:${id}`,

  // vaqtinchalik o'tkazishlar
  asgDel: (id: string) => `a:del:${id}`,
  asgDelYes: (id: string) => `a:dely:${id}`,

  // mashina tarixi
  vehHistory: (id: string) => `v:hist:${id}`,

  // hisobotlar (rid = report id, iid = item id, n = ekipajdagi tartib raqami)
  /** from='h' — mashinaning hisobotlar tarixidan ochilgan (⬅️ Orqaga tarixga qaytaradi) */
  repView: (rid: string, from?: 'h') => `r:v:${rid}${from ? `:${from}` : ''}`,
  repItem: (rid: string, iid: string, from?: 'h') => `r:i:${rid}:${iid}${from ? `:${from}` : ''}`,
  /** n — nomi, m — summa va to'lovlar (chivi bilan) */
  repEdit: (field: 'n' | 'm', rid: string, iid: string) => `r:e${field}:${rid}:${iid}`,
  repDel: (rid: string, iid: string) => `r:d:${rid}:${iid}`,
  repDelYes: (rid: string, iid: string) => `r:dy:${rid}:${iid}`,
  repSplit: (rid: string, iid: string) => `r:s:${rid}:${iid}`,
  repSplitEqual: (rid: string, iid: string) => `r:se:${rid}:${iid}`,
  repSplitOne: (rid: string, iid: string, n: number) => `r:s1:${rid}:${iid}:${n}`,
  repSplitCustom: (rid: string, iid: string) => `r:sc:${rid}:${iid}`,
  repCollector: (rid: string, iid: string) => `r:c:${rid}:${iid}`,
  repCollectorSet: (rid: string, iid: string, n: number) => `r:cs:${rid}:${iid}:${n}`,
  repAdd: (rid: string) => `r:a:${rid}`,
  repHistory: (rid: string) => `r:h:${rid}`,
  repNew: (vehicleId: string, date: string) => `r:n:${vehicleId}:${date.replace(/-/g, '')}`,

  repStart: 'r:start',

  // statistika (p = davr: 'YYYYMMDDYYYYMMDD')
  statsMenu: 'st:menu',
  statsPreset: (key: string) => `st:p:${key}`,
  statsOverview: (p: { from: string; to: string }) => `st:o:${compactPeriod(p)}`,
  statsVehicles: (p: { from: string; to: string }) => `st:v:${compactPeriod(p)}`,
  statsEmployees: (p: { from: string; to: string }) => `st:e:${compactPeriod(p)}`,
  statsExcel: (p: { from: string; to: string }) => `st:x:${compactPeriod(p)}`,
  statsPick: 'st:pick',

  // sozlamalar
  setMenu: 'set:menu',
  setRules: 'set:rules',
  /** ulush qoidasi (i — tartib raqami): kartochka / ulush / chegara / o'chirish / o'chirish tasdig'i */
  setRule: (i: number) => `set:r:${i}`,
  setRuleShare: (i: number) => `set:r:${i}:s`,
  setRuleMax: (i: number) => `set:r:${i}:m`,
  setRuleDel: (i: number) => `set:r:${i}:d`,
  setRuleDelOk: (i: number) => `set:r:${i}:dy`,
  setRuleAdd: 'set:r:add',
  setTime: (which: 'r1' | 'r2' | 'sum') => `set:t:${which}`,
  catList: (kind: 'e' | 'i') => `cat:l:${kind}`,
  catActive: (id: string) => `cat:a:${id}`,
  catEmployee: (id: string) => `cat:w:${id}`,
  catAdd: (kind: 'e' | 'i') => `cat:add:${kind}`,

  // pul: kassa, topshirish, yozuvlar
  kassa: 'k:view',
  kassaReceive: 'k:recv',
  expenseMenu: 'x:menu',
  expenseNew: 'x:exp',
  advanceNew: 'x:adv',
  payoutNew: 'x:pay',
  empBalance: (id: string) => `k:e:${id}`,
  empAdvance: (id: string) => `k:adv:${id}`,
  empPayout: (id: string) => `k:pay:${id}`,
  pendingList: 'h:list',
  handoverOk: (g: string) => `h:ok:${g}`,
  handoverNo: (g: string) => `h:no:${g}`,
  /** scope: 'all' | 'me' | employeeId */
  ledgerList: (scope: string, page: number) => `l:ls:${scope}:${page}`,
  /** scope — qaysi ro'yxatdan ochilgan (⬅️ Orqaga o'shanga qaytaradi) */
  ledgerView: (id: string, scope?: string) => `l:v:${id}${scope ? `:${scope}` : ''}`,
  ledgerAmount: (id: string) => `l:ea:${id}`,
  ledgerNote: (id: string) => `l:en:${id}`,
  ledgerDel: (id: string) => `l:d:${id}`,
  ledgerDelYes: (id: string) => `l:dy:${id}`,
  openings: 'o:menu',
  openingKassa: (m: 'cash' | 'card') => `o:k:${m}`,
  openingEmployee: 'o:emp',

  // admin: kunlar bo'yicha
  day: (date: string) => `rd:${date.replace(/-/g, '')}`,
  dayPick: 'rd:pick',

  // admin: 📋 Hisobotlar filtri (holat foydalanuvchida saqlanadi)
  rfShow: 'rf:show',
  rfPreset: (p: 'today' | '7' | '30' | 'all') => `rf:p:${p}`,
  rfRange: 'rf:range',
  rfVehicleMenu: 'rf:vm',
  rfEmployeeMenu: 'rf:em',
  rfVehicle: (id: string) => `rf:v:${id}`,
  rfEmployee: (id: string) => `rf:e:${id}`,
  rfPage: (n: number) => `rf:pg:${n}`,
  rfExcel: 'rf:x',
  rfNoop: 'rf:noop',
} as const;

const ID = '([a-f0-9]{24})';
export const CBR = {
  vehView: new RegExp(`^v:view:${ID}$`),
  vehName: new RegExp(`^v:name:${ID}$`),
  vehPlate: new RegExp(`^v:plate:${ID}$`),
  vehOff: new RegExp(`^v:off:${ID}$`),
  vehOffYes: new RegExp(`^v:offy:${ID}$`),
  vehOn: new RegExp(`^v:on:${ID}$`),

  empView: new RegExp(`^e:view:${ID}$`),
  empName: new RegExp(`^e:name:${ID}$`),
  empPhone: new RegExp(`^e:phone:${ID}$`),
  empVehicle: new RegExp(`^e:dv:${ID}$`),
  empVehicleSet: new RegExp(`^e:dvs:${ID}:${ID}$`),
  empTemp: new RegExp(`^e:tmp:${ID}$`),
  empInvite: new RegExp(`^e:inv:${ID}$`),
  empOff: new RegExp(`^e:off:${ID}$`),
  empOffYes: new RegExp(`^e:offy:${ID}$`),
  empOn: new RegExp(`^e:on:${ID}$`),

  asgDel: new RegExp(`^a:del:${ID}$`),
  asgDelYes: new RegExp(`^a:dely:${ID}$`),

  vehHistory: new RegExp(`^v:hist:${ID}$`),

  repView: new RegExp(`^r:v:${ID}(?::(h))?$`),
  repItem: new RegExp(`^r:i:${ID}:${ID}(?::(h))?$`),
  ledgerView: new RegExp(`^l:v:${ID}(?::(all|me|[a-f0-9]{24}))?$`),
  repEdit: new RegExp(`^r:e([nm]):${ID}:${ID}$`),
  repDel: new RegExp(`^r:d:${ID}:${ID}$`),
  repDelYes: new RegExp(`^r:dy:${ID}:${ID}$`),
  repSplit: new RegExp(`^r:s:${ID}:${ID}$`),
  repSplitEqual: new RegExp(`^r:se:${ID}:${ID}$`),
  repSplitOne: new RegExp(`^r:s1:${ID}:${ID}:(\\d+)$`),
  repSplitCustom: new RegExp(`^r:sc:${ID}:${ID}$`),
  repCollector: new RegExp(`^r:c:${ID}:${ID}$`),
  repCollectorSet: new RegExp(`^r:cs:${ID}:${ID}:(\\d+)$`),
  repAdd: new RegExp(`^r:a:${ID}$`),
  repHistory: new RegExp(`^r:h:${ID}$`),
  repNew: new RegExp(`^r:n:${ID}:(\\d{8})$`),

  day: /^rd:(\d{8})$/,
  rfPreset: /^rf:p:(today|7|30|all)$/,
  rfVehicle: /^rf:v:(all|[a-f0-9]{24})$/,
  rfEmployee: /^rf:e:(all|[a-f0-9]{24})$/,
  rfPage: /^rf:pg:(\d+)$/,

  statsPreset: /^st:p:(today|yesterday|week|lastweek|month|lastmonth)$/,
  statsPeriod: /^st:([ovex]):(\d{8})(\d{8})$/,

  empMoney: new RegExp(`^k:(e|adv|pay):${ID}$`),
  handover: /^h:(ok|no):([a-f0-9]{16})$/,
  ledgerList: /^l:ls:(all|me|[a-f0-9]{24}):(\d+)$/,
  ledgerAct: new RegExp(`^l:(v|ea|en|d|dy):${ID}$`),
  openingKassa: /^o:k:(cash|card)$/,

  setTime: /^set:t:(r1|r2|sum)$/,
  setRule: /^set:r:(\d{1,2})(?::(s|m|d|dy))?$/,
  catList: /^cat:l:([ei])$/,
  catActive: new RegExp(`^cat:a:${ID}$`),
  catEmployee: new RegExp(`^cat:w:${ID}$`),
  catAdd: /^cat:add:([ei])$/,
} as const;

function compactPeriod(p: { from: string; to: string }): string {
  return p.from.replace(/-/g, '') + p.to.replace(/-/g, '');
}

/** '20261214' → '2026-12-14' */
export function dateFromCb(compact: string): string {
  return `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}`;
}
