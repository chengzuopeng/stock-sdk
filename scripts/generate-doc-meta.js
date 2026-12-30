import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const currentFilePath = fileURLToPath(import.meta.url);
const currentDir = path.dirname(currentFilePath);
const rootDir = path.resolve(currentDir, '..');
const docsDir = process.env.DOCS_DIR || 'website';

async function readJson(relativePath) {
  const absolutePath = path.join(rootDir, relativePath);
  return JSON.parse(await fs.readFile(absolutePath, 'utf8'));
}

async function readText(relativePath) {
  const absolutePath = path.join(rootDir, relativePath);
  return fs.readFile(absolutePath, 'utf8');
}

function extractInterfaceBody(source, interfaceName) {
  const pattern = new RegExp(
    `export interface ${interfaceName} \\{([\\s\\S]*?)\\n\\}`,
    'm'
  );
  const match = source.match(pattern);
  return match?.[1] ?? '';
}

function extractOptionalKeys(interfaceBody) {
  return Array.from(
    interfaceBody.matchAll(/^\s*([A-Za-z0-9_]+)\?:/gm),
    (match) => match[1]
  );
}

function extractProviderNames(source) {
  const match = source.match(/export type ProviderName =([\s\S]*?);/m);
  if (!match) {
    return [];
  }
  return Array.from(match[1].matchAll(/'([^']+)'/g), (item) => item[1]);
}

function extractNamedExports(source) {
  const exportNames = [];
  for (const match of source.matchAll(/export \{([^}]+)\} from/g)) {
    const names = match[1]
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => item.split(/\s+as\s+/)[0].trim());
    exportNames.push(...names);
  }
  return exportNames;
}

function extractSdkMethods(source) {
  if (!source.includes('export class StockSDK')) {
    return [];
  }

  const methods = new Set();
  for (const match of source.matchAll(
    /^\s{2}(?:async\s+)?(?!constructor\b)([A-Za-z0-9_]+)\(/gm
  )) {
    methods.add(match[1]);
  }

  return [...methods];
}

/**
 * v2 命名空间方法面来自唯一事实源 src/spec/methods.ts(CLI/MCP 同源派生),
 * 文档闸门同样从 spec 提取点分方法名(quotes.cn 等),
 * 与 sdk.ts 顶层方法(search)合并构成完整 SDK 方法面。
 */
function extractSpecMethodPaths(specSource) {
  const paths = new Set();
  for (const match of specSource.matchAll(/path:\s*\[([^\]]+)\]/g)) {
    const parts = match[1]
      .split(',')
      .map((part) => part.trim().replace(/^['"]|['"]$/g, ''))
      .filter(Boolean);
    if (parts.length > 0) {
      paths.add(parts.join('.'));
    }
  }
  return [...paths];
}

async function collectBuildArtifact(relativePath) {
  const absolutePath = path.join(rootDir, relativePath);
  try {
    const content = await fs.readFile(absolutePath);
    return {
      path: relativePath,
      bytes: content.byteLength,
      gzipBytes: gzipSync(content).byteLength,
    };
  } catch {
    return null;
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  return `${(bytes / 1024).toFixed(2)} KB`;
}

function getRequestOptionType(optionName, docsMeta) {
  switch (optionName) {
    case 'baseUrl':
      return 'string';
    case 'timeout':
      return 'number';
    case 'retry':
      return 'RetryOptions';
    case 'headers':
      return 'Record<string, string>';
    case 'userAgent':
      return 'string';
    case 'rateLimit':
      return docsMeta.requestConfig.rateLimitType;
    case 'rotateUserAgent':
      return 'boolean';
    case 'circuitBreaker':
      return 'CircuitBreakerOptions';
    case 'providerPolicies':
      return docsMeta.requestConfig.providerPoliciesType;
    // R3-11:P0 给这三项补了说明但漏了类型 case,summary.md 渲染成 `unknown`。
    // 类型字符串取 src/core/request.ts 中 RequestClientOptions 的真实声明。
    case 'fetchImpl':
      return 'FetchImpl';
    case 'signal':
      return 'AbortSignal';
    case 'hooks':
      return 'RequestHooks';
    default:
      return 'unknown';
  }
}

function renderMethodGroup(group, sdkMethods, locale) {
  const methods = group.methods.filter((method) => sdkMethods.includes(method));
  if (methods.length === 0) {
    return '';
  }

  return [
    `### ${locale === 'en' ? group.titleEn : group.titleZh}`,
    '',
    methods.map((method) => `- \`${method}\``).join('\n'),
  ].join('\n');
}

export function renderSummaryMarkdown(docsMeta, meta, locale = 'zh') {
  const requestRows = meta.request.optionNames
    .map((optionName) => {
      const type = getRequestOptionType(optionName, docsMeta);
      const description =
        docsMeta.summary.requestOptionDescriptions[optionName] ?? '待补充说明。';
      return `| \`${optionName}\` | \`${type}\` | ${description} |`;
    })
    .join('\n');

  const providerLines = meta.request.providerNames
    .map((providerName) => {
      const description =
        docsMeta.summary.providerDescriptions[providerName] ?? '未配置额外说明。';
      return `- \`${providerName}\`：${description}`;
    })
    .join('\n');

  const buildRows = [meta.build.indexJs, meta.build.indexCjs]
    .filter(Boolean)
    .map((artifact) => {
      const gzipBytes = formatBytes(artifact.gzipBytes);
      return `| \`${artifact.path}\` | ${formatBytes(artifact.bytes)} | ${gzipBytes} |`;
    })
    .join('\n');

  const methodGroups = docsMeta.summary.methodGroups
    .map((group) => renderMethodGroup(group, meta.sdk.methods, locale))
    .filter(Boolean)
    .join('\n\n');

  if (locale === 'en') {
    return `# Stock SDK overview

> Generated from the SDK source and package metadata.

${docsMeta.site.descriptionEn}

## Package and entry points

This page describes \`${meta.package.name}@${meta.package.version}\`. See the [installation guide](/en/guide/installation) for the latest stable package.

| Entry file | Size | Gzip |
| --- | --- | --- |
${buildRows}

## Requests and indicators

- [Request options](/en/guide/request-governance) include ${meta.request.optionNames.map((key) => `\`${key}\``).join(', ')}.
- [Indicators](/en/guide/indicators) support ${meta.indicators.optionKeys.map((key) => `\`${key}\``).join(', ')}.

## SDK methods

${methodGroups}

## Further reading

- [Quick start](/en/guide/getting-started)
- [Browser usage](/en/guide/browser)
- [API reference](/en/api/)
- [Playground](/en/playground/)`;
  }

  return `# Stock SDK 文档总览

> 此页面由脚本自动生成，请不要手动编辑。

## 项目定位

- 包名：\`${meta.package.name}\`
- 当前版本：\`${meta.package.version}\`
- 定位：${docsMeta.site.descriptionZh}
- 核心卖点：${docsMeta.marketing.taglineZh}

## 构建产物

| 文件 | 体积 | Gzip |
| --- | --- | --- |
${buildRows}

## 请求治理能力

| 配置项 | 类型 | 说明 |
| --- | --- | --- |
${requestRows}

### Provider 策略覆盖

${providerLines}

## 技术指标能力

- 支持的 \`IndicatorOptions\` 键：${meta.indicators.optionKeys
    .map((key) => `\`${key}\``)
    .join('、')}
- 独立导出的计算函数：${meta.indicators.calcMethods
    .map((method) => `\`${method}\``)
    .join('、')}

## SDK 方法分组

${methodGroups}

## 相关页面

- [快速开始](/guide/getting-started)
- [错误处理与重试](/guide/retry)
- [请求治理](/guide/request-governance)
- [期货与期权](/guide/futures-options)
- [复权说明](/guide/dividend-adjustment)
- [API 总览](/api/)`;
}

export async function generateDocMeta(options = {}) {
  const { write = true } = options;
  const [
    packageJson,
    docsMeta,
    requestSource,
    providerPolicySource,
    indicatorTypesSource,
    indicatorIndexSource,
    sdkSource,
    specSource,
  ] =
    await Promise.all([
      readJson('package.json'),
      readJson('docs-meta/sdk.json'),
      readText('src/core/request.ts'),
      readText('src/core/providerPolicy.ts'),
      readText('src/indicators/types.ts'),
      readText('src/indicators/index.ts'),
      readText('src/sdk.ts'),
      readText('src/spec/methods.ts'),
    ]);

  const indicatorOptionsBody = extractInterfaceBody(
    indicatorTypesSource,
    'IndicatorOptions'
  );
  const requestOptionsBody = extractInterfaceBody(
    requestSource,
    'RequestClientOptions'
  );
  const indicatorExports = extractNamedExports(indicatorIndexSource).filter((name) =>
    name.startsWith('calc')
  );
  const [indexJs, indexCjs] = await Promise.all([
    collectBuildArtifact('dist/index.js'),
    collectBuildArtifact('dist/index.cjs'),
  ]);

  const meta = {
    generatedAt: new Date().toISOString(),
    package: {
      name: packageJson.name,
      version: packageJson.version,
      description: packageJson.description,
    },
    marketing: docsMeta.marketing,
    request: {
      optionNames: extractOptionalKeys(requestOptionsBody),
      providerNames: extractProviderNames(providerPolicySource),
      rateLimitType: docsMeta.requestConfig.rateLimitType,
      providerPoliciesType: docsMeta.requestConfig.providerPoliciesType,
    },
    indicators: {
      optionKeys: extractOptionalKeys(indicatorOptionsBody),
      calcMethods: indicatorExports,
    },
    sdk: {
      methods: [
        ...new Set([
          ...extractSpecMethodPaths(specSource),
          ...extractSdkMethods(sdkSource),
        ]),
      ],
    },
    build: {
      indexJs,
      indexCjs,
      formatted: {
        indexJs: indexJs ? formatBytes(indexJs.bytes) : null,
        indexCjs: indexCjs ? formatBytes(indexCjs.bytes) : null,
      },
    },
  };

  if (write) {
    const generatedDir = path.join(rootDir, docsDir, '.generated');
    const metaOutputPath = path.join(generatedDir, 'sdk-meta.json');
    await fs.mkdir(generatedDir, { recursive: true });
    await fs.writeFile(metaOutputPath, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
    for (const locale of ['zh', 'en']) {
      const dir = path.join(rootDir, docsDir, locale === 'en' ? 'en' : '');
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(
        path.join(dir, 'summary.md'),
        `${renderSummaryMarkdown(docsMeta, meta, locale)}\n`,
        'utf8'
      );
    }
  }

  return meta;
}

if (process.argv[1] && path.resolve(process.argv[1]) === currentFilePath) {
  await generateDocMeta();
  console.log(`Generated ${docsDir}/.generated/sdk-meta.json`);
  console.log(`Generated ${docsDir}/summary.md and ${docsDir}/en/summary.md`);
}
