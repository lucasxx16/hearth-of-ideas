import fc from 'fast-check';

// 每条属性至少运行 100 次（design：Testing Strategy）
fc.configureGlobal({ numRuns: 100 });
