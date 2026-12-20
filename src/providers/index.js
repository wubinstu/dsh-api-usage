import { deepseekProvider } from './deepseek.js';
import { opencodeGoProvider } from './opencode-go.js';
import { stepfunProvider } from './stepfun.js';

export { deepseekProvider, opencodeGoProvider, stepfunProvider };
export { parseOpenCodeGoUsage, OPENCODE_GO_USAGE_URL } from './opencode-go.js';

export const BUILTIN_PROVIDERS = Object.freeze([
  deepseekProvider,
  stepfunProvider,
  opencodeGoProvider,
]);
