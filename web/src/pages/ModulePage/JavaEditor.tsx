import { java } from '@codemirror/lang-java';
import { indentWithTab } from '@codemirror/commands';
import { keymap } from '@codemirror/view';
import { oneDark } from '@codemirror/theme-one-dark';
import CodeMirror from '@uiw/react-codemirror';
import { useMemo } from 'react';
import styles from './ModulePage.module.scss';

type Props = {
  value: string;
  onChange: (value: string) => void;
};

export function JavaEditor({ value, onChange }: Props) {
  const extensions = useMemo(() => [java(), keymap.of([indentWithTab])], []);

  return (
    <div className={styles.editorWrap}>
      <div className={styles.editor}>
        <CodeMirror
          value={value}
          height="360px"
          theme={oneDark}
          extensions={extensions}
          onChange={onChange}
          basicSetup={{ tabSize: 4 }}
        />
      </div>
    </div>
  );
}
