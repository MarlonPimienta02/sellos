import React, { useRef, useState } from 'react';
import { Image as ImageIcon, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { compressLogoFileToDataUrl, sanitizeImageUrl } from '@/lib/utils';

export interface LogoUploaderProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
}

export const LogoUploader: React.FC<LogoUploaderProps> = ({
  id = 'logo-upload-input',
  value,
  onChange,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isUploadedDataUri = value.trim().startsWith('data:image/');
  const safePreview = sanitizeImageUrl(value);

  const processFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const dataUrl = await compressLogoFileToDataUrl(file);
      onChange(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el logo.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div className="space-y-2.5">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void processFile(e.dataTransfer.files?.[0]);
        }}
        className={
          dragging
            ? 'flex items-center gap-3.5 rounded-xl border border-[#2F6BFF] bg-[#151D33] p-3 transition-colors'
            : 'flex items-center gap-3.5 rounded-xl border border-white/10 bg-[#141417] p-3 transition-colors'
        }
      >
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#1C1C22] flex items-center justify-center">
          {safePreview ? (
            <img
              src={safePreview}
              alt="Vista previa del logo"
              referrerPolicy="no-referrer"
              className="h-full w-full object-contain p-1"
            />
          ) : (
            <ImageIcon className="h-5 w-5 text-[#6E6E6E]" />
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              id={id}
              type="file"
              accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
              onChange={(e) => void processFile(e.target.files?.[0])}
              className="hidden"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{uploading ? 'Optimizando...' : 'Subir PNG / JPG'}</span>
            </Button>

            {value.trim() && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setError(null);
                  onChange('');
                }}
              >
                <Trash2 className="h-3.5 w-3.5 text-[#8C8C8C]" />
                <span>Quitar</span>
              </Button>
            )}
          </div>

          <p className="text-[11px] text-[#8C8C8C]">
            {isUploadedDataUri
              ? 'Imagen PNG/JPG cargada y lista para guardar en tu tarjeta.'
              : 'Arrastra aquí tu logo en PNG o JPG, o pega un enlace externo abajo.'}
          </p>
        </div>
      </div>

      {!isUploadedDataUri && (
        <Input
          aria-label="URL del logo (opcional)"
          value={value}
          onChange={(e) => {
            setError(null);
            onChange(e.target.value);
          }}
          placeholder="O pega una URL externa: https://..."
        />
      )}

      {error && (
        <p className="text-xs font-medium text-[#C4B5FD]" role="alert">
          {error}
        </p>
      )}
    </div>
  );
};
