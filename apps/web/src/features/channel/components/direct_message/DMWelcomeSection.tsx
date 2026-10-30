// SPDX-License-Identifier: AGPL-3.0-or-later

import styles from '@app/features/channel/components/direct_message/DMWelcomeSection.module.css';
import type {Channel} from '@app/features/channel/models/Channel';
import {GuildIcon} from '@app/features/guild/components/popouts/GuildIcon';
import type {Guild} from '@app/features/guild/models/Guild';
import Guilds from '@app/features/guild/state/Guilds';
import {Logger} from '@app/features/platform/utils/AppLogger';
import Relationships from '@app/features/relationship/state/Relationships';
import * as RelationshipActionUtils from '@app/features/relationship/utils/RelationshipActionUtils';
import {
	ACCEPT_FRIEND_REQUEST_ACTION_DESCRIPTOR,
	CANCEL_FRIEND_REQUEST_DESCRIPTOR,
	REMOVE_FRIEND_DESCRIPTOR,
	UNBLOCK_USER_ACTION_DESCRIPTOR,
} from '@app/features/relationship/utils/RelationshipMessageDescriptors';
import {DMContextMenu} from '@app/features/ui/action_menu/DMContextMenu';
import {AvatarStack} from '@app/features/ui/avatars/AvatarStack';
import {Button} from '@app/features/ui/button/Button';
import * as ContextMenuCommands from '@app/features/ui/commands/ContextMenuCommands';
import FocusRing from '@app/features/ui/focus_ring/FocusRing';
import MobileLayout from '@app/features/ui/state/MobileLayout';
import {Tooltip} from '@app/features/ui/tooltip/Tooltip';
import * as UserProfileCommands from '@app/features/user/commands/UserProfileCommands';
import {UserProfileMembershipInfo, UserProfilePreviewBio} from '@app/features/user/components/popouts/UserProfileShared';
import {UserProfileBadges} from '@app/features/user/components/popouts/UserProfileBadges';
import {ProfileCardContent} from '@app/features/user/components/profile/profile_card/ProfileCardContent';
import {ProfileCardBanner} from '@app/features/user/components/profile/profile_card/ProfileCardBanner';
import bannerStyles from '@app/features/user/components/profile/profile_card/ProfileCardBanner.module.css';
import {ProfileCardFooter} from '@app/features/user/components/profile/profile_card/ProfileCardFooter';
import {ProfileCardLayout} from '@app/features/user/components/profile/profile_card/ProfileCardLayout';
import {useProfileCardDisplayState} from '@app/features/user/components/profile/useProfileCardDisplayState';
import type {Profile} from '@app/features/user/models/Profile';
import Users from '@app/features/user/state/Users';
import {getProfileEffect} from '@app/features/user/utils/ProfileEffects';
import {getProfileFrame} from '@app/features/user/utils/ProfileFrames';
import * as NicknameUtils from '@app/features/user/utils/NicknameUtils';
import {createMockProfile} from '@app/features/user/utils/ProfileUtils';
import {MORE_ACTIONS_DESCRIPTOR, SEND_FRIEND_REQUEST_DESCRIPTOR} from '@app/features/user/utils/UserMessageDescriptors';
import {SIDRABOT_ID} from '@sidra/constants/src/AppConstants';
import {MEDIA_PROXY_PROFILE_BANNER_SIZE_POPOUT} from '@sidra/constants/src/MediaProxyAssetSizes';
import {RelationshipTypes} from '@sidra/constants/src/UserConstants';
import {msg, plural} from '@lingui/core/macro';
import {Trans, useLingui} from '@lingui/react/macro';
import {
	CheckCircleIcon,
	ClockCounterClockwiseIcon,
	DotsThreeIcon,
	ProhibitIcon,
	UserMinusIcon,
	UserPlusIcon,
} from '@phosphor-icons/react';
import {observer} from 'mobx-react-lite';
import type React from 'react';
import {useCallback, useEffect, useMemo, useState} from 'react';

const CLAIM_YOUR_ACCOUNT_TO_SEND_FRIEND_REQUESTS_DESCRIPTOR = msg({
	message: 'Claim your account to send friend requests.',
	comment: 'Description text in the channel and chat dm welcome section.',
});
const VERIFY_YOUR_EMAIL_ADDRESS_TO_SEND_FRIEND_REQUESTS_DESCRIPTOR = msg({
	message: 'Verify your email address to send friend requests.',
	comment: 'Description text in the channel and chat dm welcome section.',
});
const logger = new Logger('DMWelcomeSection');

interface DMWelcomeSectionProps {
	userId: string;
	channel?: Channel;
}

export const DMWelcomeSection: React.FC<DMWelcomeSectionProps> = observer(function DMWelcomeSection({userId, channel}) {
	const {i18n} = useLingui();
	const user = Users.getUser(userId);
	const relationship = Relationships.getRelationship(user?.id ?? '');
	const relationshipType = relationship?.type;
	const [profile, setProfile] = useState<Profile | null>(null);
	const mobileLayout = MobileLayout;
	const userForDisplay = user ?? Users.currentUser!;
	const fallbackProfile = useMemo(() => createMockProfile(userForDisplay), [userForDisplay]);
	const profileForDisplay = profile ?? fallbackProfile;
	const {avatarUrl, hoverAvatarUrl, bannerUrl, hoverBannerUrl, accentColor, profileData} = useProfileCardDisplayState({
		user: userForDisplay,
		profile: profileForDisplay,
		bannerSize: MEDIA_PROXY_PROFILE_BANNER_SIZE_POPOUT,
	});
	const profileMutualGuilds = useMemo(() => profile?.mutualGuilds ?? [], [profile?.mutualGuilds]);
	const mutualGuildRecords = useMemo(() => {
		return profileMutualGuilds
			.map((mutualGuild) => Guilds.getGuild(mutualGuild.id))
			.filter((guild): guild is Guild => guild !== undefined);
	}, [profileMutualGuilds]);
	useEffect(() => {
		if (!user) return;
		UserProfileCommands.fetch(user.id)
			.then((fetchedProfile) => {
				setProfile(fetchedProfile);
			})
			.catch((error) => {
				logger.error('Failed to fetch user profile:', error);
			});
	}, [user]);
	const openFullProfile = useCallback(() => {
		if (!user) return;
		UserProfileCommands.openUserProfile(user.id);
	}, [user]);
	const handleUserContextMenu = useCallback(
		(event: React.MouseEvent) => {
			if (!channel || !user) return;
			event.preventDefault();
			event.stopPropagation();
			ContextMenuCommands.openFromEvent(event, ({onClose}) => (
				<DMContextMenu
					channel={channel}
					recipient={user}
					onClose={onClose}
					data-flx="channel.direct-message.dm-welcome-section.handle-user-context-menu.dm-context-menu"
				/>
			));
		},
		[channel, user],
	);
	if (!user) {
		return null;
	}
	const displayName = NicknameUtils.getNickname(user, null, channel?.id);
	const sidraTag = NicknameUtils.formatTagForStreamerMode(
		user.id === SIDRABOT_ID ? `${displayName}#${user.discriminator}` : user.tag,
	);
	const handleSendFriendRequest = () => {
		RelationshipActionUtils.sendFriendRequest(i18n, user.id);
	};
	const handleAcceptFriendRequest = (event?: {shiftKey?: boolean}) => {
		RelationshipActionUtils.showAcceptFriendRequestConfirmation(i18n, user, {
			bypassConfirm: RelationshipActionUtils.shouldBypassRelationshipConfirmation(event),
			showShiftBypassConfirmationTip: true,
		});
	};
	const handleRemoveFriend = (event?: {shiftKey?: boolean}) => {
		RelationshipActionUtils.showRemoveFriendConfirmation(i18n, user, {
			bypassConfirm: RelationshipActionUtils.shouldBypassRelationshipConfirmation(event),
			showShiftBypassConfirmationTip: true,
		});
	};
	const handleCancelFriendRequest = () => {
		RelationshipActionUtils.cancelFriendRequest(i18n, user.id);
	};
	const hasMutualGuilds = profileMutualGuilds.length > 0;
	const currentUserUnclaimed = !(Users.currentUser?.isClaimed() ?? true);
	const shouldShowActionButton =
		!user.bot &&
		(relationshipType === undefined ||
			relationshipType === RelationshipTypes.INCOMING_REQUEST ||
			relationshipType === RelationshipTypes.OUTGOING_REQUEST ||
			relationshipType === RelationshipTypes.FRIEND ||
			relationshipType === RelationshipTypes.BLOCKED);
	const mutualGuildCount = profileMutualGuilds.length;
	const currentUserUnverified = Users.currentUser?.verified === false;
	const mutualFriendCount = profile?.mutualFriends?.length ?? 0;
	const showRelationshipAction = shouldShowActionButton;
	const relationshipActionLabel =
		relationshipType === RelationshipTypes.FRIEND
			? i18n._(REMOVE_FRIEND_DESCRIPTOR)
			: relationshipType === RelationshipTypes.INCOMING_REQUEST
				? i18n._(ACCEPT_FRIEND_REQUEST_ACTION_DESCRIPTOR)
				: relationshipType === RelationshipTypes.OUTGOING_REQUEST
					? i18n._(CANCEL_FRIEND_REQUEST_DESCRIPTOR)
					: relationshipType === RelationshipTypes.BLOCKED
						? i18n._(UNBLOCK_USER_ACTION_DESCRIPTOR)
						: i18n._(SEND_FRIEND_REQUEST_DESCRIPTOR);
	const relationshipActionIcon =
		relationshipType === RelationshipTypes.FRIEND ? (
			<UserMinusIcon />
		) : relationshipType === RelationshipTypes.INCOMING_REQUEST ? (
			<CheckCircleIcon />
		) : relationshipType === RelationshipTypes.OUTGOING_REQUEST ? (
			<ClockCounterClockwiseIcon />
		) : relationshipType === RelationshipTypes.BLOCKED ? (
			<ProhibitIcon />
		) : (
			<UserPlusIcon />
		);
	const handleRelationshipAction = (event: React.MouseEvent<HTMLButtonElement>) => {
		switch (relationshipType) {
			case RelationshipTypes.FRIEND:
				handleRemoveFriend(event);
				break;
			case RelationshipTypes.INCOMING_REQUEST:
				handleAcceptFriendRequest(event);
				break;
			case RelationshipTypes.OUTGOING_REQUEST:
				handleCancelFriendRequest();
				break;
			case RelationshipTypes.BLOCKED:
				RelationshipActionUtils.showUnblockUserConfirmation(i18n, user);
				break;
			default:
				handleSendFriendRequest();
		}
	};
	const renderMutualGuilds = () => {
		if (!hasMutualGuilds && mutualFriendCount === 0) return null;
		return (
			<div
				className={styles.mutualGuildsContainer}
				data-flx="channel.direct-message.dm-welcome-section.render-mutual-guilds.mutual-guilds-container"
			>
				{mutualGuildRecords.length > 0 && (
					<AvatarStack
						size={20}
						maxVisible={3}
						data-flx="channel.direct-message.dm-welcome-section.render-mutual-guilds.avatar-stack"
					>
						{mutualGuildRecords.map((guild) => (
							<div
								key={guild.id}
								className={styles.guildIconWrapper}
								data-flx="channel.direct-message.dm-welcome-section.render-mutual-guilds.guild-icon-wrapper"
							>
								<GuildIcon
									id={guild.id}
									name={guild.name}
									icon={guild.icon}
									className={styles.guildIcon}
									sizePx={20}
									data-flx="channel.direct-message.dm-welcome-section.render-mutual-guilds.guild-icon"
								/>
							</div>
						))}
					</AvatarStack>
				)}
				<span
					className={styles.mutualGuildsText}
					data-flx="channel.direct-message.dm-welcome-section.render-mutual-guilds.mutual-guilds-text"
				>
					{hasMutualGuilds && (
						<span>
							{plural(
								{count: mutualGuildCount},
								{
									one: '# mutual community',
									other: '# mutual communities',
								},
							)}
						</span>
					)}
					{hasMutualGuilds && mutualFriendCount > 0 && (
						<span className={styles.metaDot} aria-hidden data-flx="channel.direct-message.dm-welcome-section.meta-dot">
							·
						</span>
					)}
					{mutualFriendCount > 0 && (
						<span>
							{plural(
								{count: mutualFriendCount},
								{
									one: '# mutual friend',
									other: '# mutual friends',
								},
							)}
						</span>
					)}
				</span>
			</div>
		);
	};
	return (
		<div className={styles.welcomeSection} data-flx="channel.direct-message.dm-welcome-section.welcome-section">
			<ProfileCardLayout
				className={styles.profileCard}
				borderColor={accentColor}
				effect={getProfileEffect(user)}
				frame={getProfileFrame(user, profile?.premiumType)}
				frameWidth={360}
				data-flx="channel.direct-message.dm-welcome-section.profile-card-layout"
			>
				<ProfileCardBanner
					bannerUrl={bannerUrl as string | null}
					hoverBannerUrl={hoverBannerUrl}
					bannerColor={accentColor}
					user={user}
					avatarUrl={avatarUrl}
					hoverAvatarUrl={hoverAvatarUrl}
					onAvatarClick={openFullProfile}
					onAvatarContextMenu={handleUserContextMenu}
					actions={
						<>
							{showRelationshipAction && (
								<Tooltip
									text={
										relationshipType === undefined && currentUserUnclaimed
											? i18n._(CLAIM_YOUR_ACCOUNT_TO_SEND_FRIEND_REQUESTS_DESCRIPTOR)
											: relationshipType === undefined && currentUserUnverified
												? i18n._(VERIFY_YOUR_EMAIL_ADDRESS_TO_SEND_FRIEND_REQUESTS_DESCRIPTOR)
												: relationshipActionLabel
									}
									maxWidth="xl"
								>
									<div>
										<Button
										variant="secondary"
										small
										square
										icon={relationshipActionIcon}
										className={bannerStyles.quickActionButton}
										aria-label={relationshipActionLabel}
										disabled={relationshipType === undefined && (currentUserUnclaimed || currentUserUnverified)}
										onClick={handleRelationshipAction}
										data-flx="channel.direct-message.dm-welcome-section.button.relationship-action"
									/>
									</div>
								</Tooltip>
							)}
							<Tooltip text={i18n._(MORE_ACTIONS_DESCRIPTOR)}>
								<div>
									<Button
									variant="secondary"
									small
									square
									icon={<DotsThreeIcon weight="bold" />}
									className={bannerStyles.quickActionButton}
									aria-label={i18n._(MORE_ACTIONS_DESCRIPTOR)}
									onClick={handleUserContextMenu}
									data-flx="channel.direct-message.dm-welcome-section.button.more-actions"
								/>
								</div>
							</Tooltip>
						</>
					}
					data-flx="channel.direct-message.dm-welcome-section.profile-card-banner"
				/>
				<ProfileCardContent>
					<div className={styles.identity} data-flx="channel.direct-message.dm-welcome-section.identity">
						<div className={styles.nameRow} data-flx="channel.direct-message.dm-welcome-section.name-row">
							<FocusRing offset={-2} data-flx="channel.direct-message.dm-welcome-section.focus-ring--2">
								<button
									type="button"
									onClick={openFullProfile}
									onContextMenu={handleUserContextMenu}
									className={styles.usernameButton}
									data-flx="channel.direct-message.dm-welcome-section.username-button.open-full-profile"
								>
									<span className={styles.username} data-flx="channel.direct-message.dm-welcome-section.username">
										{displayName}
									</span>
								</button>
							</FocusRing>
							<UserProfileBadges
								user={user}
								profile={profileForDisplay}
								isMobile={mobileLayout.enabled}
								inline
								data-flx="channel.direct-message.dm-welcome-section.user-profile-badges"
							/>
						</div>
						<span className={styles.tag} data-flx="channel.direct-message.dm-welcome-section.tag">
							{sidraTag}
						</span>
						{profileData?.pronouns && <span className={styles.pronouns}>{profileData.pronouns}</span>}
					</div>
					{renderMutualGuilds()}
					{profile && (
						<UserProfilePreviewBio
							profile={profile}
							profileData={profileData}
							onShowMore={openFullProfile}
							data-flx="channel.direct-message.dm-welcome-section.user-profile-preview-bio"
						/>
					)}
					<UserProfileMembershipInfo profile={profileForDisplay} user={user} />
				</ProfileCardContent>
				<ProfileCardFooter>
					<Button small fitContainer onClick={openFullProfile} data-flx="channel.direct-message.dm-welcome-section.button.open-full-profile">
						<Trans>View Full Profile</Trans>
					</Button>
				</ProfileCardFooter>
			</ProfileCardLayout>
		</div>
	);
});
