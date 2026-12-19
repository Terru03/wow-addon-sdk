import type { Diagnostic, SourceReference } from '@wow-addon/diagnostics';

/**
 * @public
 */
export type ActivationState = 'unconditional' | 'conditional' | 'unknown';
/**
 * Derived availability only; static declarations retain ActivationState.
 *
 * @public
 */
export type ResolvedAvailability = 'active' | 'inactive' | 'unknown';
/**
 * `game-api` marks a name that the game provides, such as one read by
 * `@wow-addon/game-api-names`.
 *
 * @public
 */
export type GlobalKind = 'saved-variable' | 'frame' | 'lua-global' | 'game-api';
/**
 * @public
 */
export type GlobalScope = 'account' | 'character';

/**
 * Opaque condition provenance supplied by an adapter/provider. The registry
 * retains these fields without interpreting grammar, validity or truth.
 * SourceReference and its positions are readonly too (issue #103).
 *
 * @public
 */
export interface ConditionDescriptor {
  readonly providerId: string;
  readonly name: string;
  readonly values: readonly string[];
  readonly raw: string;
  readonly source: SourceReference;
}

/**
 * Provider-neutral global symbol; origin-specific metadata belongs to the adapter, not the registry.
 *
 * @public
 */
export interface GlobalDeclaration {
  readonly name: string;
  readonly addonId: string;
  readonly kind: GlobalKind;
  readonly scope?: GlobalScope;
  readonly activationState: ActivationState;
  readonly source: SourceReference;
  /** Missing/empty provenance never overrides activationState or implies truth. */
  readonly conditions?: readonly ConditionDescriptor[];
}

/**
 * @public
 */
export interface GlobalRegistryEntry {
  readonly name: string;
  readonly declarations: readonly GlobalDeclaration[];
}

/**
 * @public
 */
export interface GlobalRegistry {
  readonly entries: readonly GlobalRegistryEntry[];
  readonly diagnostics: readonly Diagnostic[];
}

/**
 * @public
 */
export interface ListGlobalsOptions {
  readonly includeConditional?: boolean;
  readonly includeUnknown?: boolean;
}

// Compare condition sets without evaluating them. Provider IDs remain distinct.
function conditionKey(conditions: readonly ConditionDescriptor[] | undefined): string | undefined {
  if (!conditions?.length) return undefined;
  const keys = conditions.map(({ providerId, name, values }) => {
    const normalized = [...new Set(values.map(value => value.toLowerCase()))].sort();
    return JSON.stringify([providerId, name.toLowerCase(), normalized]);
  });
  return JSON.stringify(keys.sort());
}

type ScopeHistory = {
  first: GlobalDeclaration;
  unguarded?: GlobalDeclaration;
  byCondition?: Map<string, GlobalDeclaration>;
};

/**
 * Preserve first-seen order and all provenance; warn on incompatible scopes within one addon.
 *
 * @public
 */
export function buildGlobalRegistry(declarations: readonly GlobalDeclaration[]): GlobalRegistry {
  // Entries are filled in place here; callers get readonly GlobalRegistryEntry values.
  type Building = { name: string; declarations: GlobalDeclaration[] };
  const entries = new Map<string, Building>();
  const firstSavedVariableScopes = new Map<Building, Map<string, Partial<Record<GlobalScope, ScopeHistory>>>>();
  const diagnostics: Diagnostic[] = [];
  for (const declaration of declarations) {
    // Registry is independent of the syntax and provenance of providers.
    let entry = entries.get(declaration.name);
    if (!entry) {
      entry = { name: declaration.name, declarations: [] };
      entries.set(declaration.name, entry);
    }
    const scope = declaration.scope;
    if (declaration.kind === 'saved-variable' && scope !== undefined) {
      let byAddon = firstSavedVariableScopes.get(entry);
      if (!byAddon) {
        byAddon = new Map();
        firstSavedVariableScopes.set(entry, byAddon);
      }
      let firstByScope = byAddon.get(declaration.addonId);
      if (!firstByScope) {
        firstByScope = {};
        byAddon.set(declaration.addonId, firstByScope);
      }
      const key = conditionKey(declaration.conditions);
      const opposite = firstByScope[scope === 'account' ? 'character' : 'account'];
      const conflicting = key === undefined ? opposite?.first : opposite?.byCondition?.get(key) ?? opposite?.unguarded;
      if (conflicting) {
        diagnostics.push({
          code: 'SV0001', severity: 'warning',
          message: `SavedVariable ${declaration.name} uses conflicting scopes in ${declaration.addonId}`,
          source: declaration.source,
          related: [conflicting.source],
        });
      }
      const history: ScopeHistory = firstByScope[scope] ??= { first: declaration };
      // After an unguarded declaration, no later one can be the first match.
      if (!history.unguarded) {
        if (key === undefined) history.unguarded = declaration;
        else {
          const byCondition = history.byCondition ??= new Map();
          if (!byCondition.has(key)) byCondition.set(key, declaration);
        }
      }
    }
    entry.declarations.push(declaration);
  }
  return { entries: [...entries.values()], diagnostics };
}

/**
 * Only unconditionally available symbols are returned unless explicitly requested.
 *
 * @public
 */
export function listGlobals(registry: GlobalRegistry, options: ListGlobalsOptions = {}): string[] {
  const permitted = (state: ActivationState): boolean =>
    state === 'unconditional' || (state === 'conditional' && options.includeConditional === true) ||
    (state === 'unknown' && options.includeUnknown === true);
  return registry.entries
    .filter(entry => entry.declarations.some(declaration => permitted(declaration.activationState)))
    .map(entry => entry.name);
}
