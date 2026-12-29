import { createContext, useContext, useState, useCallback, useRef } from 'react';
import { AlertModal } from '../components/AlertModal';
import { ConfirmModal } from '../components/ConfirmModal';
import { PromptModal } from '../components/PromptModal';

const DialogContext = createContext(null);

export function DialogProvider({ children }) {
  const [alertState, setAlertState] = useState({ isOpen: false, title: '', message: '', variant: 'info' });
  const [confirmState, setConfirmState] = useState({
    isOpen: false,
    title: '',
    message: '',
    warningNote: '',
    checkboxLabel: '',
    variant: 'primary',
    confirmText: 'Confirmar'
  });
  const [promptState, setPromptState] = useState({
    isOpen: false,
    title: '',
    message: '',
    notice: '',
    placeholder: '',
    confirmText: 'Aceptar',
    variant: 'primary',
    required: false
  });

  const resolverRef = useRef(null);

  const showAlert = useCallback(({ title = 'Aviso', message, variant = 'info' }) => {
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setAlertState({ isOpen: true, title, message, variant });
    });
  }, []);

  const showConfirm = useCallback(({
    title = 'Confirmar',
    message,
    warningNote = '',
    checkboxLabel = '',
    variant = 'primary',
    confirmText = 'Confirmar'
  }) => {
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setConfirmState({ isOpen: true, title, message, warningNote, checkboxLabel, variant, confirmText });
    });
  }, []);

  const showPrompt = useCallback(({
    title = 'Ingresar texto',
    message = '',
    notice = '',
    placeholder = '',
    confirmText = 'Aceptar',
    variant = 'primary',
    required = false
  }) => {
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setPromptState({ isOpen: true, title, message, notice, placeholder, confirmText, variant, required });
    });
  }, []);

  const closeAlert = () => {
    setAlertState((s) => ({ ...s, isOpen: false }));
    resolverRef.current?.(true);
    resolverRef.current = null;
  };

  const closeConfirm = (result) => {
    setConfirmState((s) => ({ ...s, isOpen: false }));
    resolverRef.current?.(result);
    resolverRef.current = null;
  };

  const closePrompt = (result) => {
    setPromptState((s) => ({ ...s, isOpen: false }));
    resolverRef.current?.(result);
    resolverRef.current = null;
  };

  return (
    <DialogContext.Provider value={{ showAlert, showConfirm, showPrompt }}>
      {children}
      <AlertModal
        isOpen={alertState.isOpen}
        onClose={closeAlert}
        title={alertState.title}
        message={alertState.message}
        variant={alertState.variant}
      />
      <ConfirmModal
        isOpen={confirmState.isOpen}
        onClose={() => closeConfirm(false)}
        onConfirm={() => closeConfirm(true)}
        title={confirmState.title}
        message={confirmState.message}
        warningNote={confirmState.warningNote}
        checkboxLabel={confirmState.checkboxLabel}
        variant={confirmState.variant}
        confirmText={confirmState.confirmText}
      />
      <PromptModal
        isOpen={promptState.isOpen}
        onClose={() => closePrompt(null)}
        onSubmit={(val) => closePrompt(val)}
        title={promptState.title}
        message={promptState.message}
        notice={promptState.notice}
        placeholder={promptState.placeholder}
        confirmText={promptState.confirmText}
        variant={promptState.variant}
        required={promptState.required}
      />
    </DialogContext.Provider>
  );
}

export function useDialog() {
  return useContext(DialogContext);
}
