export enum Role {
  Admin = 'admin',
  Employee = 'employee',
}

/** Mijoz qanday to'lagani */
export enum PaymentType {
  Cash = 'cash',
  Card = 'card',
  Click = 'click',
  Payme = 'payme',
  /** Xodim turini o'zi yozgan (label), pul qo'lidami yoki firmaga tushganmi — inHand */
  Other = 'other',
  /** Eski yozuvlar uchun (Click va Payme ajratilmagan payt) */
  ClickPayme = 'click_payme',
}

/** Pul qayerda / qanday usulda harakatlandi (kassa ikki qismga bo'linadi) */
export enum MoneyMethod {
  Cash = 'cash',
  Card = 'card',
}

export enum LedgerType {
  /** xodim → admin, moyka puli */
  Handover = 'handover',
  /** xodim → admin, chivi (saqlab qo'yish uchun) */
  TipHandover = 'tip_handover',
  /** boshqa kirim */
  Income = 'income',
  /** oddiy xarajat (kassadan yoki xodim qo'lidagi puldan) */
  Expense = 'expense',
  /** xodimga avans */
  Advance = 'advance',
  /** xodimga ish haqi */
  Salary = 'salary',
  /** admin xodimga saqlab qo'ygan chivisini qaytardi */
  TipPayout = 'tip_payout',
  /** boshlang'ich qoldiq */
  Opening = 'opening',
}

export enum LedgerStatus {
  Pending = 'pending',
  Confirmed = 'confirmed',
  Rejected = 'rejected',
}

export enum PaidFrom {
  Kassa = 'kassa',
  EmployeeCash = 'employee_cash',
}

export enum OpeningKind {
  Kassa = 'kassa',
  EmployeeHand = 'employee_hand',
  EmployeeSalary = 'employee_salary',
  EmployeeTip = 'employee_tip',
}

export enum CategoryKind {
  Expense = 'expense',
  Income = 'income',
}

export enum AuditAction {
  Create = 'create',
  Update = 'update',
  Delete = 'delete',
}

export enum AuditEntity {
  User = 'user',
  Vehicle = 'vehicle',
  VehicleAssignment = 'vehicle_assignment',
  DailyReport = 'daily_report',
  Ledger = 'ledger',
  Category = 'category',
  Settings = 'settings',
}
