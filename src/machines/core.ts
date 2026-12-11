import { useReducer } from 'react';

export type StateTag = string;

export interface TaggedState<TTag extends StateTag = StateTag> {
  readonly status: TTag;
}

export interface TaggedEvent<TType extends string = string> {
  readonly type: TType;
}

export type MachineDomain =
  | 'exam'
  | 'reading'
  | 'speaking'
  | 'writing'
  | 'vocab'
  | 'speed_reading'
  | 'pedagogy'
  | 'portal'
  | 'authoring';

export interface MachineTransitionMeta<TTag extends StateTag> {
  readonly label?: string;
  readonly description: string;
  readonly allowedNext: readonly TTag[];
}

export interface MachineSpec<
  TState extends TaggedState,
  TEvent extends TaggedEvent,
> {
  readonly id: string;
  readonly title: string;
  readonly domain: MachineDomain;
  readonly files: readonly string[];
  readonly invariants: readonly string[];
  readonly initialState: TState;
  readonly states: Record<TState['status'], MachineTransitionMeta<TState['status']>>;
  readonly transition: (state: TState, event: TEvent) => TState;
}

export interface CompiledMachine<
  TState extends TaggedState,
  TEvent extends TaggedEvent,
> extends MachineSpec<TState, TEvent> {
  /** Safe transition wrapper: blocks & logs illegal state jumps instead of corrupting UI/DB state. */
  readonly safeTransition: (state: TState, event: TEvent) => TState;
  readonly canTransitionTo: (from: TState['status'], to: TState['status']) => boolean;
}

function isDevRuntime(): boolean {
  try {
    return typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production';
  } catch {
    return false;
  }
}

/**
 * Wraps a declarative state machine specification with runtime transition validation.
 * Any transition where `next.status !== state.status` MUST be declared in `states[state.status].allowedNext`.
 * Illegal transitions are rejected safely (returning `state` unchanged) so production never crashes.
 */
export function createMachine<
  TState extends TaggedState,
  TEvent extends TaggedEvent,
>(spec: MachineSpec<TState, TEvent>): CompiledMachine<TState, TEvent> {
  const canTransitionTo = (
    from: TState['status'],
    to: TState['status']
  ): boolean => {
    if (from === to) return true;
    const meta = spec.states[from];
    if (!meta) return false;
    return meta.allowedNext.includes(to);
  };

  const safeTransition = (state: TState, event: TEvent): TState => {
    const next = spec.transition(state, event);
    const statesMap = spec.states as Record<
      string,
      MachineTransitionMeta<TState['status']> | undefined
    >;
    if (!next || !statesMap[next.status]) {
      if (isDevRuntime()) {
        console.warn(
          `[StateMachine:${spec.id}] Rejected transition to unknown status "${String(
            next?.status
          )}" on event "${event.type}".`
        );
      }
      return state;
    }

    if (next.status !== state.status && !canTransitionTo(state.status, next.status)) {
      if (isDevRuntime()) {
        console.warn(
          `[StateMachine:${spec.id}] Blocked illegal transition "${state.status}" -> "${next.status}" on event "${event.type}".`
        );
      }
      return state;
    }

    return next;
  };

  return {
    ...spec,
    safeTransition,
    canTransitionTo,
  };
}

/**
 * Generates a Mermaid `stateDiagram-v2` graph directly from a MachineSpec
 * so architectural docs, AX rules, and live code can never drift out of sync.
 */
export function describeMachineMermaid<
  TState extends TaggedState,
  TEvent extends TaggedEvent,
>(
  spec: Pick<MachineSpec<TState, TEvent>, 'id' | 'initialState' | 'states'>
): string {
  const lines: string[] = [
    `%% ${spec.id}`,
    'stateDiagram-v2',
    `  [*] --> ${spec.initialState.status}`,
  ];

  const entries = Object.entries(spec.states) as Array<
    [string, MachineTransitionMeta<string>]
  >;

  for (const [status, meta] of entries) {
    if (meta.label) {
      lines.push(`  ${status}: ${meta.label}`);
    }
    for (const nextStatus of meta.allowedNext) {
      lines.push(`  ${status} --> ${nextStatus}`);
    }
  }

  return lines.join('\n');
}

/**
 * Lightweight React hook backed by `useReducer` using `machine.safeTransition`.
 */
export function useMachine<
  TState extends TaggedState,
  TEvent extends TaggedEvent,
>(
  machine: CompiledMachine<TState, TEvent>,
  customInitialState?: TState
): [TState, (event: TEvent) => void] {
  return useReducer(
    machine.safeTransition,
    customInitialState ?? machine.initialState
  );
}
