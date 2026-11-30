import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export type ToastKind = '' | 'ok' | 'err';

type ToastState = {
  message: string;
  kind: ToastKind;
  visible: boolean;
};

const initialState: ToastState = {
  message: '',
  kind: '',
  visible: false,
};

const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    showToast(state, action: PayloadAction<{ message: string; kind?: ToastKind }>) {
      state.message = action.payload.message;
      state.kind = action.payload.kind ?? '';
      state.visible = true;
    },
    hideToast(state) {
      state.visible = false;
    },
  },
});

export const { showToast, hideToast } = uiSlice.actions;
export default uiSlice.reducer;
