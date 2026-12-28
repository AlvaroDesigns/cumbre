import { Body, Controller, Get, Inject, Param, Patch, Post, Query, Req } from '@nestjs/common'
import { ApiCookieAuth } from '@nestjs/swagger'
import { type AuthedRequest } from '../../auth'
import { userId } from '../../config'
import { AiService } from './ai.service'

const uid = (req: AuthedRequest) => req.userId ?? userId

@ApiCookieAuth()
@Controller('ai')
export class AiController {
  constructor(@Inject(AiService) private ai: AiService) {}

  @Get('status')
  status(@Req() req: AuthedRequest) {
    return this.ai.status(uid(req))
  }

  @Patch('config')
  saveConfig(@Req() req: AuthedRequest, @Body() body: unknown) {
    return this.ai.saveConfig(uid(req), body)
  }

  @Post('summary')
  summary(@Req() req: AuthedRequest) {
    return this.ai.summarizeTraining(uid(req))
  }

  @Post('insights')
  insights(@Req() req: AuthedRequest) {
    return this.ai.insights(uid(req))
  }

  @Post('compare')
  compare(@Req() req: AuthedRequest, @Body() body: unknown) {
    return this.ai.comparePeriods(uid(req), body)
  }

  @Post('activity/:id')
  activity(@Req() req: AuthedRequest, @Param('id') id: string, @Query('force') force?: string) {
    return this.ai.summarizeActivity(uid(req), id, force === '1')
  }

  @Post('chat')
  chat(
    @Req() req: AuthedRequest,
    @Body('message') message: string,
    @Body('history') history?: { role: 'user' | 'assistant'; content: string }[],
  ) {
    return this.ai.chat(uid(req), String(message || ''), Array.isArray(history) ? history : [])
  }
}
