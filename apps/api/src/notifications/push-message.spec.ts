import { isEnabled, pushText, settingKey } from './push-message.js';

const ctx = { actorName: 'Ana', sessionName: 'Push Day', planName: 'Upper A' };

describe('push text', () => {
  it('names the actor and the workout, never details', () => {
    expect(pushText('like', ctx)).toEqual({ title: 'New like', body: 'Ana liked your Push Day' });
    expect(pushText('comment', ctx)?.body).toBe('Ana commented on your Push Day');
    expect(pushText('friend_request', ctx)?.body).toBe('Ana wants to be friends');
    expect(pushText('friend_accepted', ctx)?.body).toBe('Ana accepted your friend request');
    expect(pushText('plan_shared', ctx)?.body).toBe('Ana shared Upper A with you');
    expect(pushText('buddy_invite', ctx)?.body).toBe('Ana trained with you: Push Day');
    expect(pushText('buddy_accepted', ctx)?.body).toBe('Ana added your Push Day to their log');
  });

  it('falls back when names are missing', () => {
    const empty = { actorName: null, sessionName: '  ', planName: null };
    expect(pushText('like', empty)?.body).toBe('Someone liked your workout');
    expect(pushText('plan_shared', empty)?.body).toBe('Someone shared a plan with you');
  });

  it('does not push reminders or milestones from the server', () => {
    expect(pushText('plan_reminder', ctx)).toBeNull();
    expect(pushText('streak_milestone', ctx)).toBeNull();
  });
});

describe('notification settings', () => {
  it('groups related types under one switch', () => {
    expect(settingKey('friend_accepted')).toBe('friend_request');
    expect(settingKey('buddy_invite')).toBe('buddy');
    expect(settingKey('buddy_accepted')).toBe('buddy');
    expect(settingKey('like')).toBe('like');
  });

  it('treats missing switches as on', () => {
    expect(isEnabled(null, 'like')).toBe(true);
    expect(isEnabled({ like: false }, 'like')).toBe(false);
    expect(isEnabled({ like: false }, 'plan_shared')).toBe(true);
    expect(isEnabled({ friend_request: false }, 'friend_accepted')).toBe(false);
    expect(isEnabled({ buddy: 'yes' }, 'buddy_invite')).toBe(true);
  });
});
