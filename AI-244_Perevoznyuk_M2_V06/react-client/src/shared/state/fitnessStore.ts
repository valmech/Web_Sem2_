import { configureStore, createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { fitnessApi } from '../api/fitnessApi'

type FitnessUiState = { demoRole: 'viewer' | 'editor'; customerCode: string; selectedResourceIds: string[] }
const fitnessUi = createSlice({
  name: 'fitnessUi',
  initialState: { demoRole: 'viewer', customerCode: 'FITNESS-001', selectedResourceIds: [] } as FitnessUiState,
  reducers: {
    setDemoRole(state, action: PayloadAction<FitnessUiState['demoRole']>) { state.demoRole = action.payload },
    setCustomerCode(state, action: PayloadAction<string>) { state.customerCode = action.payload },
    toggleResourceSelection(state, action: PayloadAction<string>) { state.selectedResourceIds = state.selectedResourceIds.includes(action.payload) ? state.selectedResourceIds.filter((id) => id !== action.payload) : [...state.selectedResourceIds, action.payload] },
  },
})

export const { setDemoRole, setCustomerCode, toggleResourceSelection } = fitnessUi.actions
export const store = configureStore({ reducer: { fitnessUi: fitnessUi.reducer, [fitnessApi.reducerPath]: fitnessApi.reducer }, middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(fitnessApi.middleware) })
export type RootState = ReturnType<typeof store.getState>
export type AppDispatch = typeof store.dispatch
