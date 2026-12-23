import { Controller, Get, Header } from '@nestjs/common';
import type { Challenge } from 'altcha-lib';
import { CaptchaService } from './captcha.service.js';

@Controller('v1/captcha')
export class CaptchaController {
  constructor(private readonly captcha: CaptchaService) {}

  @Get('challenge')
  @Header('Cache-Control', 'no-store')
  challenge(): Promise<Challenge> {
    return this.captcha.challenge();
  }
}
