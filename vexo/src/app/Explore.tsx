// Explore: find people by name, then discover public spaces (featured, categories, the rest).
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { Compass, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { toUser } from '../data/models';
import type { UserProfile } from '../data/types';
import { db } from '../firebase';
import { useT } from '../lib/i18n';
import { navigate } from '../lib/router';
import { Discover } from './Discover';
import { useBlocked } from '../data/follows';

function usePeopleSearch(q: string) {
  const [list, setList] = useState<UserProfile[]>([]);
  useEffect(() => {
    const s = q.trim().toLowerCase().replace(/^@/, '');
    if (s.length < 2) return setList([]);
    return onSnapshot(
      query(collection(db, 'users'), where('username', '>=', s), where('username', '<=', s + ''), limit(12)),
      (qs) => setList(qs.docs.map((d) => toUser(d.id, d.data()))),
      () => setList([]),
    );
  }, [q]);
  return list;
}

export function ExplorePage() {
  const t = useT();
  const [q, setQ] = useState('');
  const blocked = useBlocked();
  const people = usePeopleSearch(q).filter((u) => !blocked.has(u.id));
  return (
    <div className="phone-page explore-page">
      <div className="page-head">
        <h1>
          <Compass size={24} aria-hidden /> {t('ex.title')}
        </h1>
      </div>
      <label className="ex-search">
        <Search size={18} aria-hidden />
        <input placeholder={t('ex.searchPeople')} value={q} onChange={(e) => setQ(e.target.value)} dir="auto" />
      </label>
      {people.length ? (
        <ul className="ex-people">
          {people.map((u) => (
            <li key={u.id}>
              <button type="button" className="ex-person" onClick={() => navigate(`/channels/@me/profile?u=${u.id}`)}>
                <Avatar user={u} size={40} />
                <span>
                  <strong>{u.displayName}</strong>
                  <span>@{u.username}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <Discover embedded />
    </div>
  );
}
