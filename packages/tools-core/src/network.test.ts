import { expect, it } from 'vitest';
import { subnet, vlsm, route, raid, mailHeaders, deliveryStatus } from './network.js';
it('handles CIDR boundaries and subnet exhaustion', () => {
  expect(subnet('255.255.255.255/32')).toContain('адресов 1');
  expect(subnet('0.0.0.0/0')).toContain('4294967296');
  expect(() => subnet('300.0.0.1/32')).toThrow();
  expect(vlsm('192.0.2.0/24 5 60')).toContain('192.0.2.64/29');
  expect(() => vlsm('192.0.2.0/29 12')).toThrow();
});
it('selects longest prefix before metric and validates RAID layout', () => {
  expect(route('192.0.2.3\n0.0.0.0/0 default 1\n192.0.2.0/24 local 5')).toContain('local');
  expect(raid('10 4 2')).toContain('4 TiB');
  expect(() => raid('10 3 2')).toThrow();
});
it('unfolds mail headers and classifies enhanced status', () => {
  expect(mailHeaders('From: A\nReceived: B\n C\n\nFrom: body')).toBe('From: A\nReceived: B C');
  expect(deliveryStatus('550 5.1.1')).toContain('Постоянная ошибка');
  expect(() => deliveryStatus('none')).toThrow();
});
