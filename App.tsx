import { useCallback, useState } from 'react';
import { PHOTOS } from './content/photos';
import { PHOTOS_PER_GAME, pickPhotos, type Playlist, type SpotCount } from './game/playlist';
import { readRecent, rememberPlayed } from './lib/recent';
import { PlayScreen } from './ui/PlayScreen';
import { TeamScreen } from './ui/team/TeamScreen';
import { TitleScreen } from './ui/TitleScreen';

type Screen =
  | { name: 'title'; notice?: string }
  | { name: 'play'; playlist: Playlist; run: number }
  | { name: 'team'; roomId: string };

/** Every game is 4 photos drawn at random, favouring ones you haven't seen lately. */
function newGame(count: SpotCount): Playlist {
  const photos = pickPhotos(PHOTOS, PHOTOS_PER_GAME, readRecent());
  rememberPlayed(photos.map((p) => p.id));
  return { count, photos };
}

/** An invite link (…/k-findy/?room=12345) opens Team mode with the code filled in, once. */
function takeInviteCode(): string | undefined {
  const params = new URLSearchParams(location.search);
  const code = (params.get('room') ?? '').replace(/\D/g, '').slice(0, 5);
  if (params.has('room')) {
    params.delete('room');
    const rest = params.toString();
    history.replaceState(null, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
  }
  return code.length === 5 ? code : undefined;
}
/** Read once when the app loads (it also tidies the address bar). */
const INVITE_CODE = takeInviteCode();

export default function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'title' });
  const [inviteCode, setInviteCode] = useState(INVITE_CODE);
  const toTitle = useCallback((notice?: string) => setScreen({ name: 'title', notice }), []);

  if (screen.name === 'team') return <TeamScreen roomId={screen.roomId} onExit={toTitle} />;
  if (screen.name === 'title') {
    return (
      <TitleScreen
        notice={screen.notice}
        inviteCode={inviteCode}
        onSolo={(count) => setScreen({ name: 'play', playlist: newGame(count), run: 0 })}
        onRoom={(roomId) => {
          setInviteCode(undefined);
          setScreen({ name: 'team', roomId });
        }}
      />
    );
  }
  return (
    <PlayScreen
      key={screen.run}
      playlist={screen.playlist}
      onExit={() => setScreen({ name: 'title' })}
      onReplay={() => setScreen({ name: 'play', playlist: newGame(screen.playlist.count), run: screen.run + 1 })}
    />
  );
}
