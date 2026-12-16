import { Injectable } from '@nestjs/common';
import { Composer } from 'grammy';
import { VehiclesService } from '../../modules/vehicles/vehicles.service';
import { CB, CBR } from '../callbacks';
import { BotContext } from '../context';
import { CONV } from '../conversations/admin.conversations';
import { BTN } from '../texts/uz';
import { AdminViewsService } from '../views/admin-views.service';
import { action, enterConversation, enterFromCard, show } from './ui';

/** 🚐 Mashinalar (faqat admin) */
@Injectable()
export class VehiclesHandler {
  constructor(
    private readonly vehicles: VehiclesService,
    private readonly views: AdminViewsService,
  ) {}

  register(admin: Composer<BotContext>): void {
    admin.hears(BTN.vehicles, async (ctx) => {
      await ctx.conversation.exitAll();
      await show(ctx, this.views.vehicleList());
    });

    admin.callbackQuery(CB.vehList, action((ctx) => show(ctx, this.views.vehicleList())));
    admin.callbackQuery(CB.vehAdd, (ctx) => enterConversation(ctx, CONV.addVehicle));
    admin.callbackQuery(CBR.vehView, action((ctx) => show(ctx, this.views.vehicleCard(ctx.match![1]))));
    admin.callbackQuery(CBR.vehName, (ctx) => enterFromCard(ctx, CONV.editVehicleName, ctx.match[1]));
    admin.callbackQuery(CBR.vehPlate, (ctx) => enterFromCard(ctx, CONV.editVehiclePlate, ctx.match[1]));
    admin.callbackQuery(
      CBR.vehOff,
      action((ctx) => show(ctx, this.views.vehicleCard(ctx.match![1], { confirmOff: true }))),
    );
    admin.callbackQuery(
      CBR.vehOffYes,
      action(async (ctx) => {
        const id = ctx.match![1];
        await this.vehicles.setActive(id, false, ctx.user!._id);
        await show(ctx, this.views.vehicleCard(id));
      }, '🚫 Nofaol qilindi'),
    );
    admin.callbackQuery(
      CBR.vehOn,
      action(async (ctx) => {
        const id = ctx.match![1];
        await this.vehicles.setActive(id, true, ctx.user!._id);
        await show(ctx, this.views.vehicleCard(id));
      }, '✅ Faollashtirildi'),
    );
  }
}
