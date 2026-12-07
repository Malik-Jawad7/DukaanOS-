import React, { useRef, useState } from 'react';
import { FileText, Image as ImageIcon, RefreshCw, Trash2, UploadCloud, AlertCircle } from 'lucide-react';
import Button from '../ui/Button';

const ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function formatFileSize(bytes) {
  if (!bytes) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ReceiptUpload({ value, onChange }) {
  const inputRef = useRef(null);
  const [error, setError] = useState('');

  const handleFile = (file) => {
    setError('');
    if (!file) return;

    if (!ACCEPTED_MIME_TYPES.includes(file.type)) {
      setError('Invalid file type. Please upload a JPG, PNG, or PDF receipt.');
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setError('File exceeds the 5 MB demo limit. Please choose a smaller file.');
      return;
    }

    const isImage = file.type.startsWith('image/');
    if (isImage) {
      const reader = new FileReader();
      reader.onload = () => {
        onChange({
          name: file.name,
          size: file.size,
          type: file.type,
          previewUrl: reader.result,
          isMockSample: false,
          uploadedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
        });
      };
      reader.readAsDataURL(file);
    } else {
      const objectUrl = URL.createObjectURL(file);
      onChange({
        name: file.name,
        size: file.size,
        type: file.type,
        previewUrl: objectUrl,
        isMockSample: false,
        uploadedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
      });
    }
  };

  const handleInputChange = (e) => {
    const file = e.target.files?.[0];
    handleFile(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-2.5">
      <input
        ref={inputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
        onChange={handleInputChange}
        className="hidden"
      />

      {!value ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full rounded-xl border border-dashed border-slate-300 bg-slate-50/70 hover:bg-slate-50 hover:border-emerald-400 px-4 py-5 flex flex-col items-center justify-center text-center transition-colors cursor-pointer"
        >
          <div className="h-9 w-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600 mb-2">
            <UploadCloud className="h-4 w-4" />
          </div>
          <p className="text-xs font-semibold text-slate-800">
            Click to upload a receipt or screenshot. Uploading a file does not verify the payment.
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Supports JPG, PNG, or PDF up to 5 MB
          </p>
        </button>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-emerald-600 shrink-0">
                {value.type?.startsWith('image/') ? (
                  <ImageIcon className="h-4 w-4" />
                ) : (
                  <FileText className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate">{value.name}</p>
                <p className="text-[11px] text-slate-500">
                  {formatFileSize(value.size)} · {value.type === 'application/pdf' ? 'PDF Document' : 'Image'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => inputRef.current?.click()}
              >
                <RefreshCw className="h-3 w-3" />
                Replace
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  onChange(null);
                  setError('');
                }}
                aria-label="Remove attachment"
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-600" />
              </Button>
            </div>
          </div>

          {value.type?.startsWith('image/') && value.previewUrl && (
            <div className="rounded-lg overflow-hidden border border-slate-200 bg-white max-h-44 flex items-center justify-center">
              <img
                src={value.previewUrl}
                alt="Payment receipt preview"
                className="max-h-44 w-auto object-contain"
              />
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <p className="text-[11px] text-slate-500">
        Note: Uploaded files are held temporarily in browser state for this frontend demo and are not stored permanently without backend storage.
      </p>
    </div>
  );
}
