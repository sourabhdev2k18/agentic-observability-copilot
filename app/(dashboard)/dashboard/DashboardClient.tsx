// file: app/(dashboard)/dashboard/DashboardClient.tsx
'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent } from '@/components/ui/card';
import clsx from 'clsx';
import LogChatModal from '@/components/LogChatModal';

export default function DashboardClient({ vendors }: { vendors: any[] }) {
  const router = useRouter();
  const [chatVendor, setChatVendor] = useState<any | null>(null);

  const VendorCard = ({ vendor }: { vendor: any }) => (
    <Card
      className={clsx(
        'relative transition-all duration-300 hover:scale-[1.03] rounded-2xl p-4 flex flex-col h-full',
        'bg-gray-800',
        'border-t-2 border-r-2',
        'border-t-green-400',
        'border-r-green-700',
        'shadow-lg shadow-green-500/10',
        'hover:border-t-green-300 hover:border-r-green-600 hover:shadow-xl hover:shadow-green-500/20'
      )}
    >
      <CardContent className="flex flex-col items-center space-y-2 flex-grow p-0 pt-2">
        <div className="flex h-28 flex-col items-center justify-center space-y-2">
          <div className="w-14 h-14 relative">
            <Image src={vendor.logo} alt={vendor.name} fill className="object-contain" sizes="56px" />
          </div>
          <h2 className="text-sm font-semibold tracking-wide text-center text-gray-100">{vendor.name}</h2>
          {vendor.badge && (
            <span className="text-[10px] font-bold bg-yellow-400 text-black px-2 py-0.5 rounded-full">{vendor.badge}</span>
          )}
        </div>
      </CardContent>
    </Card>
  );

  return (
    <div className="p-8">

      <div className="grid gap-6 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {vendors.map((v) => (
          <div key={v.name}>
            {v.type === 'mcp' ? (
              <button onClick={() => setChatVendor(v)} className="group text-left w-full h-full">
                <VendorCard vendor={v} />
              </button>
            ) : (
              <Link href={v.link} className="group">
                 <VendorCard vendor={v} />
              </Link>
            )}
          </div>
        ))}
      </div>
      
      {chatVendor && (
         <LogChatModal vendor={chatVendor} onClose={() => setChatVendor(null)} />
      )}
    </div>
  );
}
