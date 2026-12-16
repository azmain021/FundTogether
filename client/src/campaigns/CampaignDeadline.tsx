import { formatCampaignDate } from './campaign-display';

export default function CampaignDeadline({ deadline, seconds }: { deadline: string; seconds?: number }) {
  const minutes = Math.ceil((seconds ?? 0) / 60);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes % 1440 / 60);
  const left = days > 0 ? `${days}d ${hours}h` : hours > 0 ? `${hours}h ${minutes % 60}m` : seconds && seconds <= 60 ? `${seconds}s` : `${minutes}m`;

  return <>
    {seconds !== undefined && seconds > 0 && <span>{left} left · </span>}
    <span>{seconds === 0 ? 'Deadline passed' : 'Funding deadline'}{' '}
      <time dateTime={deadline}>{formatCampaignDate(deadline)} Dhaka</time>
    </span>
  </>;
}
