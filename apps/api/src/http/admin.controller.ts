import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  categoryInput, couponInput, ingredientInput, itemInput, recipeInput, roleInput, settingsInput, stationInput, stockInput,
  tableInput, userInput, zoneInput,
} from '@tabliya/contracts';
import type { z } from 'zod';
import { Can, Staff, Who } from '../core/auth';
import { invalid, zod } from '../core/errors';
import { AdminService } from '../domain/admin';
import { MenuService } from '../domain/menu';
import { ReportsService, cairoDay } from '../domain/reports';

type In<S extends z.ZodTypeAny> = z.output<S>;

@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService, private readonly menus: MenuService, private readonly reports: ReportsService) {}

  @Get('menu') @Can('menu.manage', 'inventory.manage')
  menu(@Who() s: Staff) { return this.menus.menu(s.rid, true); }

  @Post('categories') @Can('menu.manage')
  addCategory(@Who() s: Staff, @Body(zod(categoryInput)) b: In<typeof categoryInput>) { return this.admin.saveCategory(s, b); }
  @Put('categories/:id') @Can('menu.manage')
  editCategory(@Who() s: Staff, @Param('id') id: string, @Body(zod(categoryInput)) b: In<typeof categoryInput>) { return this.admin.saveCategory(s, b, id); }
  @Delete('categories/:id') @Can('menu.manage')
  dropCategory(@Who() s: Staff, @Param('id') id: string) { return this.admin.deleteCategory(s, id); }

  @Post('items') @Can('menu.manage')
  addItem(@Who() s: Staff, @Body(zod(itemInput)) b: In<typeof itemInput>) { return this.admin.saveItem(s, b); }
  @Put('items/:id') @Can('menu.manage')
  editItem(@Who() s: Staff, @Param('id') id: string, @Body(zod(itemInput)) b: In<typeof itemInput>) { return this.admin.saveItem(s, b, id); }
  @Delete('items/:id') @Can('menu.manage')
  dropItem(@Who() s: Staff, @Param('id') id: string) { return this.admin.removeItem(s, id); }

  @Post('assets') @Can('menu.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024, files: 1 } }))
  upload(@Who() s: Staff, @UploadedFile() file?: { buffer: Buffer }) {
    if (!file) throw invalid('no_file', 'اختار صورة', 'Choose an image');
    return this.admin.upload(s.rid, file.buffer);
  }

  @Post('stations') @Can('menu.manage')
  addStation(@Who() s: Staff, @Body(zod(stationInput)) b: In<typeof stationInput>) { return this.admin.saveStation(s, b); }
  @Put('stations/:id') @Can('menu.manage')
  editStation(@Who() s: Staff, @Param('id') id: string, @Body(zod(stationInput)) b: In<typeof stationInput>) { return this.admin.saveStation(s, b, id); }

  @Get('tables') @Can('tables.manage')
  tables(@Who() s: Staff) { return this.admin.tables(s.rid); }
  @Post('tables') @Can('tables.manage')
  addTable(@Who() s: Staff, @Body(zod(tableInput)) b: In<typeof tableInput>) { return this.admin.saveTable(s, b); }
  @Put('tables/:id') @Can('tables.manage')
  editTable(@Who() s: Staff, @Param('id') id: string, @Body(zod(tableInput)) b: In<typeof tableInput>) { return this.admin.saveTable(s, b, id); }
  @Delete('tables/:id') @Can('tables.manage')
  dropTable(@Who() s: Staff, @Param('id') id: string) { return this.admin.deleteTable(s, id); }
  @Post('tables/:id/rotate') @HttpCode(200) @Can('tables.manage')
  rotate(@Who() s: Staff, @Param('id') id: string) { return this.admin.rotateQr(s, id); }

  @Get('users') @Can('staff.manage', 'tables.manage')
  users(@Who() s: Staff) { return this.admin.users(s.rid); }
  @Post('users') @Can('staff.manage')
  addUser(@Who() s: Staff, @Body(zod(userInput)) b: In<typeof userInput>) { return this.admin.saveUser(s, b); }
  @Put('users/:id') @Can('staff.manage')
  editUser(@Who() s: Staff, @Param('id') id: string, @Body(zod(userInput)) b: In<typeof userInput>) { return this.admin.saveUser(s, b, id); }
  @Get('roles') @Can('staff.manage')
  roles(@Who() s: Staff) { return this.admin.roles(s.rid); }
  @Put('roles/:id') @Can('settings.manage')
  editRole(@Who() s: Staff, @Param('id') id: string, @Body(zod(roleInput)) b: In<typeof roleInput>) { return this.admin.saveRole(s, id, b.permissions); }

  @Get('zones') @Can('zones.manage')
  zones(@Who() s: Staff) { return this.admin.zones(s.rid); }
  @Post('zones') @Can('zones.manage')
  addZone(@Who() s: Staff, @Body(zod(zoneInput)) b: In<typeof zoneInput>) { return this.admin.saveZone(s, b); }
  @Put('zones/:id') @Can('zones.manage')
  editZone(@Who() s: Staff, @Param('id') id: string, @Body(zod(zoneInput)) b: In<typeof zoneInput>) { return this.admin.saveZone(s, b, id); }
  @Delete('zones/:id') @Can('zones.manage')
  dropZone(@Who() s: Staff, @Param('id') id: string) { return this.admin.deleteZone(s, id); }

  @Get('ingredients') @Can('inventory.manage')
  ingredients(@Who() s: Staff) { return this.admin.ingredients(s.rid); }
  @Get('movements') @Can('inventory.manage')
  movements(@Who() s: Staff) { return this.admin.movements(s.rid); }
  @Post('ingredients') @Can('inventory.manage')
  addIngredient(@Who() s: Staff, @Body(zod(ingredientInput)) b: In<typeof ingredientInput>) { return this.admin.saveIngredient(s, b); }
  @Put('ingredients/:id') @Can('inventory.manage')
  editIngredient(@Who() s: Staff, @Param('id') id: string, @Body(zod(ingredientInput)) b: In<typeof ingredientInput>) { return this.admin.saveIngredient(s, b, id); }
  @Delete('ingredients/:id') @Can('inventory.manage')
  dropIngredient(@Who() s: Staff, @Param('id') id: string) { return this.admin.deleteIngredient(s, id); }
  @Post('ingredients/:id/stock') @HttpCode(200) @Can('inventory.manage')
  stock(@Who() s: Staff, @Param('id') id: string, @Body(zod(stockInput)) b: In<typeof stockInput>) { return this.admin.moveStock(s, id, b); }
  @Get('items/:id/recipe') @Can('inventory.manage')
  recipe(@Who() s: Staff, @Param('id') id: string) { return this.admin.recipe(s.rid, id); }
  @Put('items/:id/recipe') @Can('inventory.manage')
  saveRecipe(@Who() s: Staff, @Param('id') id: string, @Body(zod(recipeInput)) b: In<typeof recipeInput>) { return this.admin.saveRecipe(s, id, b.lines); }

  @Get('coupons') @Can('coupons.manage')
  coupons(@Who() s: Staff) { return this.admin.coupons(s.rid); }
  @Post('coupons') @Can('coupons.manage')
  addCoupon(@Who() s: Staff, @Body(zod(couponInput)) b: In<typeof couponInput>) { return this.admin.saveCoupon(s, b); }
  @Put('coupons/:id') @Can('coupons.manage')
  editCoupon(@Who() s: Staff, @Param('id') id: string, @Body(zod(couponInput)) b: In<typeof couponInput>) { return this.admin.saveCoupon(s, b, id); }
  @Delete('coupons/:id') @Can('coupons.manage')
  dropCoupon(@Who() s: Staff, @Param('id') id: string) { return this.admin.deleteCoupon(s, id); }

  @Get('reports') @Can('reports.view')
  report(@Who() s: Staff, @Query('from') from?: string, @Query('to') to?: string) {
    const day = /^\d{4}-\d{2}-\d{2}$/;
    const today = cairoDay(new Date());
    const a = from ?? today;
    const b = to ?? today;
    if (!day.test(a) || !day.test(b) || a > b || Number.isNaN(Date.parse(a)) || Number.isNaN(Date.parse(b)))
      throw invalid('bad_range', 'المدة غلط', 'Invalid date range');
    return this.reports.report(s.rid, a, b);
  }
  @Get('audit') @Can('audit.view')
  audit(@Who() s: Staff) { return this.admin.auditLog(s.rid); }
  @Get('ratings') @Can('reports.view')
  ratings(@Who() s: Staff) { return this.admin.ratings(s.rid); }

  @Get('settings') @Can('settings.manage', 'reports.view')
  settings(@Who() s: Staff) { return this.admin.settings(s.rid); }
  @Put('settings') @Can('settings.manage')
  saveSettings(@Who() s: Staff, @Body(zod(settingsInput)) b: In<typeof settingsInput>) { return this.admin.saveSettings(s, b); }
}
