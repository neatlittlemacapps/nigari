import { Component, Suspense, type ErrorInfo, type ReactNode } from 'react';

// A part of the screen loaded on demand (React.lazy), with what to do when
// its chunk does not arrive (#1465): the person is offline, or a tab was left
// open over a release and asks for a chunk name no longer served. Without a
// boundary the rejected import is thrown up to the root and React unmounts
// the whole app: a white screen. With one, only this part is lost.
//
// While loading it shows nothing, as `<Suspense fallback={null}>` did: each
// part loads in a moment, and a placeholder would flash. `loading` is for a
// part that something stands under: it keeps the place, or shows what can be
// read already (a page's head before its fields). When loading fails
// it shows `failed` (an Alert in place, for a part that has a place on the
// screen) and calls `onFailed` (for a menu or a sheet: close it and say so
// where the screen says things).
//
// React.lazy keeps a failed import's rejection, so a part that failed fails
// again at once when mounted again: a caller that unmounts it in `onFailed`
// is told again on the next try, rather than opening nothing in silence. A
// reload fetches the app afresh, which is what the messages ask for.

export type OnDemandProps = {
  /** The lazily loaded part. */
  children: ReactNode;
  /** Shown in its place until it is there. */
  loading?: ReactNode;
  /** Shown in its place once it failed to load (already translated). */
  failed?: ReactNode;
  /** Called once when it failed to load. */
  onFailed?: () => void;
};

type State = { failed: boolean };

export class OnDemand extends Component<OnDemandProps, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Kept in the console for whoever looks: which chunk, and from where.
    console.warn('A part loaded on demand did not load:', error, info.componentStack);
    this.props.onFailed?.();
  }

  render() {
    if (this.state.failed) return this.props.failed ?? null;
    return <Suspense fallback={this.props.loading ?? null}>{this.props.children}</Suspense>;
  }
}
