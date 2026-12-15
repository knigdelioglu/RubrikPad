export {
  appDomainReducer,
  createInitialAppDomainState,
  extractAppDataState,
  type AppDomainState,
  type AppDomainAction,
} from './appReducer.ts';

export {
  AppStateProvider,
  useAppState,
  type AppStateContextValue,
} from './AppStateContext.tsx';
