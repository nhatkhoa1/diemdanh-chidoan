import LeaderboardView from '../components/LeaderboardView.jsx';

export default function AdminStats({ token, block, onToast }) {
  return (
    <LeaderboardView
      token={token}
      block={block}
      isAdmin={true}
      onToast={onToast}
    />
  );
}
