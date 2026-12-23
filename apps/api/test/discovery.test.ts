import { Injectable } from '@nestjs/common';
import { DiscoveryModule, DiscoveryService } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { ClockProvider } from '../src/common/ports/clock.port.js';
import { ErasureStepProvider } from '../src/common/ports/erasure-step.port.js';

@ErasureStepProvider()
@Injectable()
class SampleStep {}

@ClockProvider()
@Injectable()
class SampleClock {}

describe('marked providers', () => {
  it.each([
    [ErasureStepProvider, SampleStep],
    [ClockProvider, SampleClock],
  ])('should be found without a central list', async (marker, provider) => {
    const module = await Test.createTestingModule({
      imports: [DiscoveryModule],
      providers: [SampleStep, SampleClock],
    }).compile();

    const found = module.get(DiscoveryService).getProviders({ metadataKey: marker.KEY });

    expect(found.map((wrapper) => wrapper.metatype)).toEqual([provider]);
  });
});
