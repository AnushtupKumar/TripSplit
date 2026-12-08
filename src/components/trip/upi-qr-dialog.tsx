'use client';

import * as React from 'react';
import { Copy, QrCode } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { generateQrMatrix } from '@/lib/qr';

export interface UpiQrTarget {
  fromName: string;
  toName: string;
  upiId: string;
  amountFormatted: string;
  upiUri: string;
}

interface UpiQrDialogProps {
  qrTx: UpiQrTarget | null;
  onClose: () => void;
}

export function UpiQrDialog({ qrTx, onClose }: UpiQrDialogProps) {
  return (
    <Dialog open={qrTx !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="size-4 text-primary" />
            Scan to Pay {qrTx?.toName}
          </DialogTitle>
          <DialogDescription>
            {qrTx?.fromName} → {qrTx?.toName} •{' '}
            <span className="font-mono font-semibold text-foreground">
              {qrTx?.amountFormatted}
            </span>
          </DialogDescription>
        </DialogHeader>
        {qrTx &&
          (() => {
            const matrix = generateQrMatrix(qrTx.upiUri);
            const size = matrix.length;
            return (
              <div className="flex flex-col items-center gap-4 py-2">
                <div className="rounded-xl border bg-white p-4 shadow-sm">
                  <svg
                    viewBox={`0 0 ${size} ${size}`}
                    className="size-48"
                    shapeRendering="crispEdges"
                    role="img"
                    aria-label={`UPI QR code for ${qrTx.upiId}`}
                  >
                    <rect width={size} height={size} fill="#ffffff" />
                    {matrix.map((row, r) =>
                      row.map((cell, c) =>
                        cell ? (
                          <rect
                            key={`${r}-${c}`}
                            x={c}
                            y={r}
                            width={1}
                            height={1}
                            fill="#000000"
                          />
                        ) : null
                      )
                    )}
                  </svg>
                </div>
                <div className="flex w-full items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs">
                  <span className="truncate font-mono">{qrTx.upiId}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={async () => {
                      await navigator.clipboard.writeText(qrTx.upiId);
                      toast.success('UPI ID copied');
                    }}
                  >
                    <Copy className="mr-1 size-3" />
                    Copy
                  </Button>
                </div>
              </div>
            );
          })()}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
