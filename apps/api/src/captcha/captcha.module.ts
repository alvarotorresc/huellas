import { Global, Module } from '@nestjs/common';
import { CaptchaController } from './captcha.controller.js';
import { CAPTCHA_CONFIG, CAPTCHA_DEFAULTS, CaptchaService } from './captcha.service.js';

@Global()
@Module({
  controllers: [CaptchaController],
  providers: [{ provide: CAPTCHA_CONFIG, useValue: CAPTCHA_DEFAULTS }, CaptchaService],
  exports: [CaptchaService],
})
export class CaptchaModule {}
