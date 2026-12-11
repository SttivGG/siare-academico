const { appendFileSync } = require('node:fs');

class EvidenceReporter {
  onBegin(config, suite) {
    this.write({ event: 'begin', tests: suite.allTests().length });
  }
  onTestEnd(test, result) {
    const [, project, file, ...title] = test.titlePath();
    const causes = result.errors.map((error) => {
      const text = error.message ?? '';
      return ['Target crashed', 'Target page, context or browser has been closed', 'Timeout', 'strict mode violation']
        .find((label) => text.includes(label)) ?? 'assertion_or_other';
    });
    this.write({ event: 'result', project, file, title: title.join(' / '), status: result.status,
      expected: test.expectedStatus, duration_ms: result.duration, retry: result.retry, causes });
  }
  onEnd(result) {
    this.write({ event: 'end', status: result.status });
  }
  write(data) {
    appendFileSync(process.env.QA_PLAYWRIGHT_EVIDENCE, JSON.stringify(data) + '\n', 'utf8');
  }
}

module.exports = EvidenceReporter;
