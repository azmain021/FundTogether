import { Controller, Get, Header, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/roles.guard';
import { SessionGuard } from '../auth/session.guard';
import { UserRole } from '../common/enums';
import { ReportRangeDto } from './dto/report-range.dto';
import { overviewCsv } from './overview-csv';
import { ReportsService } from './reports.service';

@Controller('admin/reports')
@UseGuards(SessionGuard)
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('overview')
  @Roles(UserRole.Admin)
  @Header('Cache-Control', 'no-store')
  overview(@Query() query: ReportRangeDto) {
    return this.reports.overview(query);
  }

  @Get('overview.csv')
  @Roles(UserRole.Admin)
  @Header('Cache-Control', 'no-store')
  async download(@Query() query: ReportRangeDto) {
    const csv = overviewCsv(await this.reports.overview(query));
    return new StreamableFile(Buffer.from(csv, 'utf8'), {
      type: 'text/csv; charset=utf-8',
      disposition: 'attachment; filename="fundtogether-overview.csv"',
    });
  }
}
