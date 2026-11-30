import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from './index';
import { showToast, type ToastKind } from './uiSlice';

export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();

export function useToast() {
  const dispatch = useAppDispatch();
  return (message: string, kind: ToastKind = '') => {
    dispatch(showToast({ message, kind }));
  };
}
