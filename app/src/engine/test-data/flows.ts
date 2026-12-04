// 手写的测试样例数据集。全部标记为 TEST（Requirement 5.6、7.1–7.4）。
// 这里的标题、摘要、授权与审稿理由都是为演示交互而虚构的测试文本，不是任何真实研究结论；
// 每个 artifact 的标题都以"测试样例 / Test sample："开头，source_url 只用示例域名或空字符串。

import type { LicenseSource, Verdict } from '../types';

export type RawEvent = Record<string, unknown>;

interface ArtifactSpec {
  title: string;
  summary: string;
  source_url: string;
  license_spdx?: string;
  license_source?: LicenseSource;
  compliance_note?: string;
}

interface StepSpec {
  type: string;
  verdict?: Verdict;
  verdict_reason?: string;
  message?: string;
}

export interface FlowSpec {
  name: string;
  /** 小时偏移，保证流与流之间时间不重叠 */
  hour: number;
  artifact: ArtifactSpec;
  steps: StepSpec[];
}

const TITLE_PREFIX = '测试样例 / Test sample：';

export const FLOW_SPECS: readonly FlowSpec[] = [
  {
    name: 'accepted',
    hour: 9,
    artifact: {
      title: `${TITLE_PREFIX}像素风番茄钟开源仓库`,
      summary: '测试样例 / Test sample：用于演示"审稿通过、放入书架"的虚构研究摘要，不代表真实检索结果。',
      source_url: 'https://example.com/test-sample/pixel-pomodoro',
      license_spdx: 'MIT',
      license_source: 'github_api',
      compliance_note: '测试样例：未发现授权冲突（虚构的合规说明）。',
    },
    steps: [
      { type: 'research.started' },
      { type: 'research.progress', verdict: 'pending', verdict_reason: '' },
      { type: 'research.completed', verdict: 'pending', verdict_reason: '' },
      { type: 'review.started', verdict: 'pending', verdict_reason: '' },
      { type: 'compliance.clear', verdict: 'pending', verdict_reason: '' },
      {
        type: 'review.accepted',
        verdict: 'accepted',
        verdict_reason: '测试样例：虚构的审稿理由——来源可访问、授权依据完整，予以收录。',
      },
    ],
  },
  {
    name: 'rejected',
    hour: 10,
    artifact: {
      title: `${TITLE_PREFIX}来源不明的"全网最强提示词"合集`,
      summary: '测试样例 / Test sample：用于演示"拒稿后扔进壁炉、档案仍保留原文"的虚构摘要。',
      source_url: 'https://example.org/test-sample/unverified-prompt-pack',
    },
    steps: [
      { type: 'research.started' },
      { type: 'research.completed', verdict: 'pending', verdict_reason: '' },
      { type: 'review.started', verdict: 'pending', verdict_reason: '' },
      {
        type: 'review.rejected',
        verdict: 'rejected',
        verdict_reason: '测试样例：虚构的拒稿理由——只有二手转帖，找不到可核实的原始出处。',
      },
    ],
  },
  {
    name: 'revision',
    hour: 11,
    artifact: {
      title: `${TITLE_PREFIX}本地优先笔记应用的同步方案`,
      summary: '测试样例 / Test sample：用于演示"盖修订章退回"的虚构摘要。',
      source_url: 'https://example.com/test-sample/local-first-sync',
      license_spdx: 'Apache-2.0',
    },
    steps: [
      { type: 'research.started' },
      { type: 'research.completed', verdict: 'pending', verdict_reason: '' },
      { type: 'review.started', verdict: 'pending', verdict_reason: '' },
      {
        type: 'review.revision_requested',
        verdict: 'revision_requested',
        verdict_reason: '测试样例：虚构的修订意见——请补充授权依据来源，并附上原始仓库链接。',
      },
    ],
  },
  {
    name: 'license-warning',
    hour: 12,
    artifact: {
      title: `${TITLE_PREFIX}可直接复制进 MIT 项目的解析器`,
      summary: '测试样例 / Test sample：用于演示契约小恶魔"发现授权风险"的虚构摘要。',
      source_url: 'https://example.org/test-sample/gpl-parser',
      license_spdx: 'GPL-3.0-only',
      license_source: 'license_file',
      compliance_note: 'GPL 代码混入 MIT 项目（测试样例）：复制后整体需按 GPL 发布，与 MIT 项目的预期不符。',
    },
    steps: [
      { type: 'research.started' },
      { type: 'research.completed', verdict: 'pending', verdict_reason: '' },
      { type: 'compliance.warning', verdict: 'pending', verdict_reason: '' },
    ],
  },
  {
    name: 'empty',
    hour: 13,
    artifact: {
      title: `${TITLE_PREFIX}冷门话题检索（无结果）`,
      summary: '测试样例 / Test sample：搜索已完成但没有找到候选，这不是失败。',
      source_url: '',
    },
    steps: [
      { type: 'research.started' },
      { type: 'research.empty', verdict: 'empty', verdict_reason: '测试样例：检索完成，0 个候选。' },
    ],
  },
  {
    name: 'blocked',
    hour: 14,
    artifact: {
      title: `${TITLE_PREFIX}需要登录才能查看的社区帖子`,
      summary: '测试样例 / Test sample：被登录墙或验证码拦住，未取得内容，这不是失败。',
      source_url: 'https://example.com/test-sample/login-wall',
    },
    steps: [
      { type: 'research.started' },
      { type: 'research.blocked', verdict: 'blocked', verdict_reason: '测试样例：页面要求登录与验证码，未读取正文。' },
    ],
  },
  {
    name: 'unknown',
    hour: 15,
    artifact: {
      title: `${TITLE_PREFIX}响应超时的数据集页面`,
      summary: '测试样例 / Test sample：请求超时，状态不明，这不是失败。',
      source_url: 'https://example.org/test-sample/timeout-dataset',
      license_source: 'unknown',
    },
    steps: [
      { type: 'research.started' },
      { type: 'research.unknown', verdict: 'unknown', verdict_reason: '测试样例：请求超时，无法判断结果。' },
    ],
  },
  {
    name: 'review-blocked',
    hour: 16,
    artifact: {
      title: `${TITLE_PREFIX}没有 LICENSE 文件的小工具仓库`,
      summary: '测试样例 / Test sample：用于演示"审稿受阻"与"未授权，预设保留所有权利"的虚构摘要。',
      source_url: 'https://example.com/test-sample/no-license-tool',
      license_source: 'none',
    },
    steps: [
      { type: 'research.started' },
      { type: 'research.completed', verdict: 'pending', verdict_reason: '' },
      { type: 'review.started', verdict: 'pending', verdict_reason: '' },
      {
        type: 'review.blocked',
        verdict: 'blocked',
        verdict_reason: '测试样例：审稿所需的原文暂时无法访问，审稿受阻（不是拒稿）。',
      },
    ],
  },
  {
    name: 'license-unknown',
    hour: 17,
    artifact: {
      title: `${TITLE_PREFIX}标注了 CC BY-NC 但仓库没有 LICENSE 的素材包`,
      summary: '测试样例 / Test sample：用于演示"授权无法判断"与"依据冲突"的虚构摘要。',
      source_url: 'https://example.org/test-sample/nc-assets',
      license_spdx: 'CC-BY-NC-4.0',
      license_source: 'none',
      compliance_note: '测试样例：README 自称 CC BY-NC，但仓库内没有 LICENSE 文件，无法判断。',
    },
    steps: [
      { type: 'research.started' },
      { type: 'research.completed', verdict: 'pending', verdict_reason: '' },
      { type: 'compliance.unknown', verdict: 'pending', verdict_reason: '' },
    ],
  },
];

function stamp(hour: number, minute: number): string {
  return `2026-11-18T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`;
}

export function buildFlowEvents(spec: FlowSpec): RawEvent[] {
  return spec.steps.map((step, i) => {
    const timestamp = stamp(spec.hour, i * 2);
    const event: RawEvent = {
      event_id: `test-${spec.name}-${String(i + 1).padStart(2, '0')}`,
      type: step.type,
      timestamp,
    };
    if (step.verdict !== undefined) {
      const artifact: Record<string, unknown> = {
        run_id: `test-run-${spec.name}`,
        candidate_id: `test-cand-${spec.name}`,
        title: spec.artifact.title,
        summary: spec.artifact.summary,
        source_url: spec.artifact.source_url,
        verdict: step.verdict,
        verdict_reason: step.verdict_reason ?? '',
        timestamp,
        is_replay: false,
      };
      if (spec.artifact.license_spdx !== undefined) artifact['license_spdx'] = spec.artifact.license_spdx;
      if (spec.artifact.license_source !== undefined) artifact['license_source'] = spec.artifact.license_source;
      if (spec.artifact.compliance_note !== undefined) artifact['compliance_note'] = spec.artifact.compliance_note;
      event['artifact'] = artifact;
    }
    if (spec.name === 'accepted' && step.type.startsWith('review.')) {
      event['review_provenance'] = { attempt_id: 'test-accepted-claude', provider: 'anthropic', model: 'claude-test-fixture', simulated: true };
      if (event.artifact && typeof event.artifact === 'object') {
        const art = event.artifact as Record<string, unknown>;
        art.title = `${art.title} [TEST · 模拟 Claude 审稿 / simulated Claude review]`;
      }
    }
    if (step.message !== undefined) event['message'] = step.message;
    return event;
  });
}
