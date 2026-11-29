import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { backend } from '@/api/backend';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import RulesForm from '@/components/client/RulesForm';
import BrandForm from '@/components/client/BrandForm';
import DetailsForm from '@/components/client/DetailsForm';
import StyleForm from '@/components/client/StyleForm';
import ChannelsForm from '@/components/client/ChannelsForm';

const TABS = [['rules', 'Posting rules'], ['channels', 'Channels'], ['brand', 'Brand'], ['style', 'Design style'], ['details', 'Details']];

export default function ClientSettings() {
  const { clientId } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'rules';
  const { data: client, isLoading, error } = useQuery({ queryKey: ['client', clientId], queryFn: () => backend.clients.get(clientId) });

  if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Loading client" />;
  if (error) return <p className="text-sm text-destructive" role="alert">{error.message}</p>;

  return (
    <div className="mx-auto max-w-4xl">
      <Link to={`/clients/${client.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />{client.name} calendar
      </Link>
      <h1 className="mt-2 text-xl font-semibold md:text-2xl">{client.name} settings</h1>
      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })} className="mt-6">
        <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">{TABS.map(([k, l]) => <TabsTrigger key={k} value={k}>{l}</TabsTrigger>)}</TabsList>
        <div className="mt-4 rounded-xl border bg-card px-4 pb-6 pt-5 sm:px-6 sm:pt-6">
          <TabsContent value="rules" className="mt-0"><RulesForm client={client} /></TabsContent>
          <TabsContent value="channels" className="mt-0"><ChannelsForm client={client} /></TabsContent>
          <TabsContent value="brand" className="mt-0"><BrandForm client={client} /></TabsContent>
          <TabsContent value="style" className="mt-0"><StyleForm client={client} /></TabsContent>
          <TabsContent value="details" className="mt-0"><DetailsForm client={client} /></TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
