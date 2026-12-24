import { Injectable } from '@nestjs/common'
import { PrismaClient } from '@cumbre/database'
import { userId } from './config'
@Injectable()
export class Db extends PrismaClient {
  async onModuleInit() {
    await this.user.upsert({
      where: { id: userId },
      create: { id: userId, profile: { create: {} }, settings: { create: {} } },
      update: {},
    })
  }
  onModuleDestroy() {
    return this.$disconnect()
  }
}
