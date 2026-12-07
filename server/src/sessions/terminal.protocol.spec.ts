import { parseOpenMessage, parseResizeMessage } from './terminal.protocol.js';

describe('terminal protocol', () => {
  it('parses an open message and fills in the default size', () => {
    expect(parseOpenMessage('{"type":"open","token":"t","deviceId":"edge-01"}')).toEqual({
      type: 'open',
      token: 't',
      deviceId: 'edge-01',
      cols: 80,
      rows: 24,
    });
  });

  it('rejects invalid open messages', () => {
    for (const text of [
      'not json',
      '{"type":"resize","cols":80,"rows":24}',
      '{"type":"open","deviceId":"edge-01"}',
      '{"type":"open","token":"t","deviceId":"fl.>"}',
      '{"type":"open","token":"t","deviceId":"edge-01","cols":0}',
    ]) {
      expect(parseOpenMessage(text)).toBeUndefined();
    }
  });

  it('parses resize messages within limits', () => {
    expect(parseResizeMessage('{"type":"resize","cols":132,"rows":40}')).toEqual({
      type: 'resize',
      cols: 132,
      rows: 40,
    });
    expect(parseResizeMessage('{"type":"resize","cols":5000,"rows":40}')).toBeUndefined();
  });
});
