import { Keyboard } from 'grammy';
import { Role } from '../../common/enums';
import { BTN } from '../texts/uz';

export const adminMenu = new Keyboard()
  .text(BTN.income).text(BTN.expense).row()
  .text(BTN.kassa).text(BTN.reports).row()
  .text(BTN.vehicles).text(BTN.employees).row()
  .text(BTN.stats).text(BTN.settings)
  .resized()
  .persistent();

export const employeeMenu = new Keyboard()
  .text(BTN.submitReport).text(BTN.handover).row()
  .text(BTN.employeeExpense).text(BTN.myBalance).row()
  .text(BTN.myHistory)
  .resized()
  .persistent();

export function menuFor(role: Role): Keyboard {
  return role === Role.Admin ? adminMenu : employeeMenu;
}

export const ADMIN_BUTTONS: string[] = [
  BTN.income, BTN.expense, BTN.kassa, BTN.reports,
  BTN.vehicles, BTN.employees, BTN.stats, BTN.settings,
];

export const EMPLOYEE_BUTTONS: string[] = [
  BTN.submitReport, BTN.handover, BTN.employeeExpense, BTN.myBalance, BTN.myHistory,
];
