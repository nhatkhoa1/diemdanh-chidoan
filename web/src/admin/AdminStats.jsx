import LeaderboardView from '../components/LeaderboardView.jsx';

export default function AdminStats({ token, onToast }) {
  return (
    <LeaderboardView
      token={token}
      isAdmin={true}
      onToast={onToast}
    />
  );
}
