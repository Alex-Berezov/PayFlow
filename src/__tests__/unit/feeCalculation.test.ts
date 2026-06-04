import { calculateFee } from '../../services/invoiceService';

describe('calculateFee', () => {
  it('should correctly calculate fee and amountToReceive for whole numbers', () => {
    // 10000 копеек (100 руб), комиссия 5%
    const result = calculateFee(10000, 5);
    expect(result.fee).toBe(500);               // 500 копеек = 5 руб
    expect(result.amountToReceive).toBe(9500);   // 9500 копеек = 95 руб
  });

  it('should round fee UP (ceil) when result is fractional', () => {
    // 1001 копейка, комиссия 3% => 1001 * 0.03 = 30.03 => ceil = 31
    const result = calculateFee(1001, 3);
    expect(result.fee).toBe(31);
    expect(result.amountToReceive).toBe(1001 - 31);
  });

  it('should return fee = 0 for 0% commission', () => {
    const result = calculateFee(10000, 0);
    expect(result.fee).toBe(0);
    expect(result.amountToReceive).toBe(10000);
  });

  it('should handle 100% commission', () => {
    const result = calculateFee(5000, 100);
    expect(result.fee).toBe(5000);
    expect(result.amountToReceive).toBe(0);
  });

  it('should handle small amounts with fractional fee', () => {
    // 1 копейка, 5% => 1 * 0.05 = 0.05 => ceil = 1
    const result = calculateFee(1, 5);
    expect(result.fee).toBe(1);
    expect(result.amountToReceive).toBe(0);
  });

  it('should handle large amounts precisely', () => {
    // 999999999 копеек (~10M руб), комиссия 3.5%
    // 999999999 * 0.035 = 34999999.965 => ceil = 35000000
    const result = calculateFee(999999999, 3.5);
    expect(result.fee).toBe(35000000);
    expect(result.amountToReceive).toBe(999999999 - 35000000);
  });

  it('should handle fractional feePercent precisely', () => {
    // 10000 копеек, комиссия 2.75%
    // 10000 * 0.0275 = 275 (точное число)
    const result = calculateFee(10000, 2.75);
    expect(result.fee).toBe(275);
    expect(result.amountToReceive).toBe(9725);
  });

  it('should handle amount where fee results in exact integer', () => {
    // 20000 копеек, комиссия 10% => fee = 2000 (точно)
    const result = calculateFee(20000, 10);
    expect(result.fee).toBe(2000);
    expect(result.amountToReceive).toBe(18000);
  });
});
