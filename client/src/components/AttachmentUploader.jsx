import { Paperclip, Trash2 } from 'lucide-react';
import { useDialog } from '../config/DialogContext';
import { getUploadMaxSizeMb } from '../utils/attachmentUpload';

const FORBIDDEN_EXTS = [
  '.exe', '.bat', '.cmd', '.msi', '.ps1', '.vbs', '.vbe',
  '.js', '.mjs', '.cjs', '.sh', '.dll', '.scr', '.jar', '.hta', '.com', '.pif', '.reg'
];

export function AttachmentUploader({ files = [], onChange, maxFiles = 5, maxMb = getUploadMaxSizeMb() }) {
  const { showAlert } = useDialog();

  const handleSelect = async (e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    if (picked.length === 0) return;

    const valid = [];
    for (const file of picked) {
      const lower = file.name.toLowerCase();
      const parts = lower.split('.');
      const hasForbidden = parts.slice(1).some((ext) => FORBIDDEN_EXTS.includes(`.${ext}`));
      if (hasForbidden) {
        await showAlert({
          title: 'Archivo bloqueado por seguridad',
          message: `El archivo "${file.name}" tiene una extensión ejecutables/prohibida y no puede adjuntarse.`,
          variant: 'error'
        });
        continue;
      }
      if (file.size > maxMb * 1024 * 1024) {
        await showAlert({
          title: 'Archivo demasiado grande',
          message: `"${file.name}" supera el límite de ${maxMb} MB.`,
          variant: 'warning'
        });
        continue;
      }
      valid.push(file);
    }

    onChange([...files, ...valid].slice(0, maxFiles));
  };

  return (
    <div>
      <label className="btn btn-secondary btn-sm attachment-upload-btn" style={{ cursor: 'pointer' }}>
        <Paperclip size={15} /> Adjuntar archivos
        <input
          type="file"
          multiple
          accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.xlsx,.xls,.docx,.doc,.pptx,.zip,.log"
          style={{ display: 'none' }}
          onChange={handleSelect}
        />
      </label>
      <div className="attachment-upload-hint">
        Fotos, PDF, Office · máx. {maxMb} MB (hasta {maxFiles})
      </div>

      {files.length > 0 && (
        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {files.map((f, idx) => (
            <div
              key={`${f.name}-${idx}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '6px 10px',
                borderRadius: 10,
                background: 'var(--surface-hover)',
                fontSize: '0.84rem',
                minWidth: 0
              }}
            >
              <span
                style={{
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
              >
                {f.name} ({Math.max(1, Math.round(f.size / 1024))} KB)
              </span>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 30, height: 30, flexShrink: 0 }}
                onClick={() => onChange(files.filter((_, i) => i !== idx))}
                aria-label="Quitar archivo"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
