// SPDX-License-Identifier: AGPL-3.0-or-later

import styles from '@app/features/messaging/components/ProfileShareCard.module.css';
import RuntimeConfig from '@app/features/app/state/RuntimeConfig';
import Authentication from '@app/features/auth/state/Authentication';
import * as RelationshipActionUtils from '@app/features/relationship/utils/RelationshipActionUtils';
import Relationships from '@app/features/relationship/state/Relationships';
import {UserContextMenu} from '@app/features/ui/action_menu/UserContextMenu';
import {Button} from '@app/features/ui/button/Button';
import * as ContextMenuCommands from '@app/features/ui/commands/ContextMenuCommands';
import {Tooltip} from '@app/features/ui/tooltip/Tooltip';
import * as UserProfileCommands from '@app/features/user/commands/UserProfileCommands';
import {UserProfileBadges} from '@app/features/user/components/popouts/UserProfileBadges';
import {
	UserProfileMembershipInfo,
	UserProfilePreviewBio,
} from '@app/features/user/components/popouts/UserProfileShared';
import {ProfileCardBanner} from '@app/features/user/components/profile/profile_card/ProfileCardBanner';
import {ProfileCardContent} from '@app/features/user/components/profile/profile_card/ProfileCardContent';
import {ProfileCardFooter} from '@app/features/user/components/profile/profile_card/ProfileCardFooter';
import {ProfileCardLayout} from '@app/features/user/components/profile/profile_card/ProfileCardLayout';
import {ProfileCardUserInfo} from '@app/features/user/components/profile/profile_card/ProfileCardUserInfo';
import bannerStyles from '@app/features/user/components/profile/profile_card/ProfileCardBanner.module.css';
import {useProfileCardDisplayState} from '@app/features/user/components/profile/useProfileCardDisplayState';
import {PROFILE_POPOUT_GEOMETRY_STYLE} from '@app/features/user/constants/UserProfileSurfaceGeometry';
import {Profile} from '@app/features/user/models/Profile';
import {User} from '@app/features/user/models/User';
import Users from '@app/features/user/state/Users';
import * as NicknameUtils from '@app/features/user/utils/NicknameUtils';
import {
	ACCEPT_FRIEND_REQUEST_DESCRIPTOR,
	CANCEL_FRIEND_REQUEST_DESCRIPTOR,
	REMOVE_FRIEND_DESCRIPTOR,
} from '@app/features/relationship/utils/RelationshipMessageDescriptors';
import {
	MORE_ACTIONS_DESCRIPTOR,
	SEND_FRIEND_REQUEST_DESCRIPTOR,
	UNBLOCK_USER_DESCRIPTOR,
} from '@app/features/user/utils/UserMessageDescriptors';
import {PublicUserFlags, RelationshipTypes} from '@sidra/constants/src/UserConstants';
import type {ProfileShareSnapshot} from '@app/features/messaging/utils/ProfileShareUtils';
import {msg} from '@lingui/core/macro';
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
import {useCallback, useMemo} from 'react';

const MUTUAL_FRIENDS_DESCRIPTOR = msg({
	message: '{count, plural, one {# mutual friend} other {# mutual friends}}',
	comment: 'Mutual friend count shown on a shared profile card. Preserve the count placeholder.',
});
const MUTUAL_COMMUNITIES_DESCRIPTOR = msg({
	message: '{count, plural, one {# mutual community} other {# mutual communities}}',
	comment: 'Mutual community count shown on a shared profile card. Preserve the count placeholder.',
});

interface ProfileShareCardProps {
	snapshot: ProfileShareSnapshot;
}

export const ProfileShareCard: React.FC<ProfileShareCardProps> = observer(({snapshot}) => {
	const user = useMemo(() => new User(snapshot.user), [snapshot]);
	const profile = useMemo(() => {
		return new Profile({
			user: snapshot.user,
			user_profile: snapshot.profile,
			timezone_offset: null,
			premium_type: snapshot.premiumType ?? undefined,
			premium_since: snapshot.premiumSince ?? undefined,
			premium_lifetime_sequence: snapshot.premiumLifetimeSequence ?? undefined,
		});
	}, [snapshot]);

	return <LoadedProfileShareCard user={user} profile={profile} snapshot={snapshot} />;
});

const LoadedProfileShareCard = observer(
	({user, profile, snapshot}: {user: User; profile: Profile; snapshot: ProfileShareSnapshot}) => {
	const {i18n} = useLingui();
	const {avatarUrl, hoverAvatarUrl, bannerUrl, hoverBannerUrl, accentColor, profileData} = useProfileCardDisplayState({
		user,
		profile,
	});
	const mutualFriendCount = snapshot.mutualFriendCount;
	const mutualCommunityCount = snapshot.mutualCommunityCount;
	const isCurrentUser = user.id === Authentication.currentUserId;
	const relationshipType = Relationships.getRelationship(user.id)?.type;
	const isFriendlyBot = user.bot && (user.flags & PublicUserFlags.FRIENDLY_BOT) === PublicUserFlags.FRIENDLY_BOT;
	const currentUserUnclaimed = !(Users.currentUser?.isClaimed() ?? true);
	const showRelationshipAction =
		!isCurrentUser &&
		(!user.bot || isFriendlyBot) &&
		(!RuntimeConfig.friendsDisabled || relationshipType === RelationshipTypes.BLOCKED);
	const relationshipActionLabel =
		relationshipType === RelationshipTypes.BLOCKED
			? i18n._(UNBLOCK_USER_DESCRIPTOR)
			: relationshipType === RelationshipTypes.FRIEND
				? i18n._(REMOVE_FRIEND_DESCRIPTOR)
				: relationshipType === RelationshipTypes.INCOMING_REQUEST
					? i18n._(ACCEPT_FRIEND_REQUEST_DESCRIPTOR)
					: relationshipType === RelationshipTypes.OUTGOING_REQUEST
						? i18n._(CANCEL_FRIEND_REQUEST_DESCRIPTOR)
						: i18n._(SEND_FRIEND_REQUEST_DESCRIPTOR);
	const relationshipActionIcon =
		relationshipType === RelationshipTypes.BLOCKED ? (
			<ProhibitIcon />
		) : relationshipType === RelationshipTypes.FRIEND ? (
			<UserMinusIcon />
		) : relationshipType === RelationshipTypes.INCOMING_REQUEST ? (
			<CheckCircleIcon />
		) : relationshipType === RelationshipTypes.OUTGOING_REQUEST ? (
			<ClockCounterClockwiseIcon />
		) : (
			<UserPlusIcon />
		);
	const openProfile = useCallback(() => {
		UserProfileCommands.openUserProfile(user.id);
	}, [user.id]);
	const handleRelationshipAction = useCallback(() => {
		switch (relationshipType) {
			case RelationshipTypes.BLOCKED:
				RelationshipActionUtils.showUnblockUserConfirmation(i18n, user);
				break;
			case RelationshipTypes.FRIEND:
				RelationshipActionUtils.showRemoveFriendConfirmation(i18n, user);
				break;
			case RelationshipTypes.INCOMING_REQUEST:
				RelationshipActionUtils.showAcceptFriendRequestConfirmation(i18n, user);
				break;
			case RelationshipTypes.OUTGOING_REQUEST:
				void RelationshipActionUtils.cancelFriendRequest(i18n, user.id);
				break;
			default:
				RelationshipActionUtils.sendFriendRequest(i18n, user.id);
		}
	}, [i18n, relationshipType, user]);
	const handleOpenUserContextMenu = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
		ContextMenuCommands.openFromElementBottomRight(event, ({onClose}) => (
			<UserContextMenu user={user} onClose={onClose} />
		));
	}, [user]);
	const displayName = NicknameUtils.getNickname(user);

	return (
		<div className={styles.shareCard} data-flx="messaging.profile-share-card.share-card">
			<ProfileCardLayout
				borderColor={accentColor}
				style={PROFILE_POPOUT_GEOMETRY_STYLE}
				frameWidth={302}
				reserveSideSpill={true}
				effect={snapshot.profileEffect}
				frame={snapshot.profileFrame}
				loadCosmeticCatalog={false}
				data-flx="messaging.profile-share-card.profile-card-layout"
			>
				<ProfileCardBanner
					bannerUrl={bannerUrl}
					hoverBannerUrl={hoverBannerUrl}
					bannerColor={accentColor}
					user={user}
					avatarUrl={avatarUrl}
					hoverAvatarUrl={hoverAvatarUrl}
					actions={
						<>
							{showRelationshipAction && (
								<Tooltip text={relationshipActionLabel}>
									<div>
										<Button
										variant="secondary"
										small
										square
										icon={relationshipActionIcon}
										className={bannerStyles.quickActionButton}
										aria-label={relationshipActionLabel}
										onClick={handleRelationshipAction}
										disabled={relationshipType === undefined && currentUserUnclaimed}
										data-flx="messaging.profile-share-card.button.relationship-action"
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
									onClick={handleOpenUserContextMenu}
									data-flx="messaging.profile-share-card.button.more-actions"
								/>
								</div>
							</Tooltip>
						</>
					}
					isClickable={true}
					onAvatarClick={openProfile}
					data-flx="messaging.profile-share-card.profile-card-banner"
				/>
				<ProfileCardContent data-flx="messaging.profile-share-card.profile-card-content">
					<ProfileCardUserInfo
						badges={
							<UserProfileBadges
								user={user}
								profile={profile}
								inline
								loadData={false}
								badgeIds={snapshot.sidraBadgeIds}
							/>
						}
						displayName={displayName}
						user={user}
						pronouns={profileData?.pronouns}
						showUsername={true}
						isClickable={true}
						onDisplayNameClick={openProfile}
						onUsernameClick={openProfile}
						data-flx="messaging.profile-share-card.profile-card-user-info"
					/>
					{user.id !== Users.currentUserId && (mutualFriendCount > 0 || mutualCommunityCount > 0) && (
						<div className={styles.mutualInfo} data-flx="messaging.profile-share-card.mutual-info">
							{mutualFriendCount > 0 && i18n._(MUTUAL_FRIENDS_DESCRIPTOR, {count: mutualFriendCount})}
							{mutualCommunityCount > 0 && i18n._(MUTUAL_COMMUNITIES_DESCRIPTOR, {count: mutualCommunityCount})}
						</div>
					)}
					<UserProfilePreviewBio
						profile={profile}
						profileData={profileData}
						onShowMore={openProfile}
						data-flx="messaging.profile-share-card.user-profile-preview-bio"
					/>
					<UserProfileMembershipInfo profile={profile} user={user} />
				</ProfileCardContent>
				<ProfileCardFooter data-flx="messaging.profile-share-card.profile-card-footer">
					<Button small fitContainer onClick={openProfile} data-flx="messaging.profile-share-card.button.open-profile">
						<Trans>View full profile</Trans>
					</Button>
				</ProfileCardFooter>
			</ProfileCardLayout>
		</div>
	);
},
);
