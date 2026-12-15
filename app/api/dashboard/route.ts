import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import { User } from '@/models/User';
import { ChaiGroup } from '@/models/ChaiGroup';
import { GroupMember } from '@/models/GroupMember';
import { DutyAssignment } from '@/models/DutyAssignment';
import { ChaiEntry } from '@/models/ChaiEntry';
import { Notification } from '@/models/Notification';
import { AuditLog } from '@/models/AuditLog';
import { seedInitialData } from '@/lib/seedData';
import { formatDateKey, generateScheduleForGroup, getISTTodayDate } from '@/lib/rotationEngine';
import { getDashboardCacheKey, redisGet, redisSet } from '@/lib/redis';

function buildDemoDashboardData(requestedGroupId?: string | null) {
  const now = getISTTodayDate();
  const todayStr = formatDateKey(now);

  const demoMembers = [
    { userId: { _id: 'demo-u1', name: 'Rahul', avatar: '/images/default-avatar.webp', email: 'rahul@example.com' }, color: '#4B7BEC', role: 'admin' },
    { userId: { _id: 'demo-u2', name: 'Amit', avatar: '/images/default-avatar.webp', email: 'amit@example.com' }, color: '#73984E', role: 'member' },
    { userId: { _id: 'demo-u3', name: 'Sandeep', avatar: '/images/default-avatar.webp', email: 'sandeep@example.com' }, color: '#E84393', role: 'member' },
    { userId: { _id: 'demo-u4', name: 'Vikas', avatar: '/images/default-avatar.webp', email: 'vikas@example.com' }, color: '#FA8231', role: 'member' },
  ];

  const demoGroups = [
    {
      _id: 'demo-office',
      name: 'Office Chai Group',
      description: 'Daily cutting chai & tech charcha with the core team',
      role: 'member' as const,
      isDefault: true,
      canDelete: false,
      memberCount: 4,
      workingDaysCount: 6,
      workingDays: [1, 2, 3, 4, 5, 6],
      bannerImage: '/images/golden-hour-tapri.webp',
      inviteCode: 'CHAI-OFFICE-99',
      nextDuty: { date: todayStr, assignedTo: 'Rahul', isUser: false },
    },
    {
      _id: 'demo-friends',
      name: 'Friends Chai Club',
      description: 'Sham ki tapri baazi with old college buddies',
      role: 'member' as const,
      isDefault: true,
      canDelete: false,
      memberCount: 4,
      workingDaysCount: 7,
      workingDays: [0, 1, 2, 3, 4, 5, 6],
      bannerImage: '/images/doston-ki-chai-banner.webp',
      inviteCode: 'CHAI-DOST-77',
      nextDuty: { date: todayStr, assignedTo: 'Amit', isUser: false },
    },
    {
      _id: 'demo-weekend',
      name: 'Weekend Chai',
      description: 'Sat-Sun special bun maska & chai',
      role: 'member' as const,
      isDefault: true,
      canDelete: false,
      memberCount: 4,
      workingDaysCount: 2,
      workingDays: [0, 6],
      bannerImage: '/images/cozy-tea-stall.webp',
      inviteCode: 'CHAI-WKND-22',
      nextDuty: { date: todayStr, assignedTo: 'Sandeep', isUser: false },
    },
  ];

  const currentGroup = demoGroups.find((g) => g._id === requestedGroupId) || demoGroups[0];

  const calendarDuties = Array.from({ length: 14 }, (_, idx) => {
    const d = new Date(now);
    d.setDate(now.getDate() - 4 + idx);
    const dateKey = formatDateKey(d);
    const m = demoMembers[idx % demoMembers.length];
    return {
      _id: `demo-duty-${idx}`,
      dutyDate: dateKey,
      assignedUserId: m.userId,
      status: idx < 4 ? 'completed' : idx === 4 ? 'pending' : 'upcoming',
      memberColor: m.color,
    };
  });

  const todayDuty = calendarDuties.find((d) => d.dutyDate === todayStr) || calendarDuties[4];
  const upcomingSchedule = calendarDuties.filter((d) => d.dutyDate > todayStr).slice(0, 5);

  return {
    success: true,
    currentUser: { _id: 'demo-guest', name: 'Rahul', email: '', avatar: '/images/default-avatar.webp' },
    currentGroup,
    members: demoMembers,
    todayDuty,
    lastBillAmount: 80,
    stats: {
      myGroupsCount: demoGroups.length,
      chaiDaysThisMonth: 12,
      totalExpenses: 960,
      groupActiveRate: '100%',
    },
    calendarDuties,
    upcomingSchedule,
    groups: demoGroups,
    recentActivity: Array.from({ length: 12 }, (_, idx) => {
      const names = ['Rahul', 'Amit', 'Sandeep', 'Vikas'];
      const d = new Date(now);
      d.setDate(now.getDate() - idx);
      return {
        _id: `demo-act-${idx + 1}`,
        action: idx % 3 === 0 ? 'Duty Swapped' : 'Chai Completed',
        reason: `${names[idx % 4]} • 4 Special Adrak Chai + Toast (₹${60 + (idx % 4) * 20})`,
        createdAt: d.toISOString(),
      };
    }),
    notifications: [
      { _id: 'demo-n1', title: 'Chai Time Reminder ☕', message: 'Aaj ki chai duty Rahul ki hai.', read: false, timeAgoText: 'just now' },
      { _id: 'demo-n2', title: 'Payment Pending 💳', message: 'Amit ka ₹60 bill pending hai.', read: false, timeAgoText: '1h ago' },
      { _id: 'demo-n3', title: 'Duty Swapped 🔄', message: 'Sandeep aur Vikas ki duty swap hui.', read: false, timeAgoText: '3h ago' },
      { _id: 'demo-n4', title: 'Chai Completed ✅', message: 'Kal ki chai ₹80 me complete hui.', read: true, timeAgoText: '1d ago' },
    ],
    unreadNotificationsCount: 3,
  };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const requestedGroupId = searchParams.get('groupId');
    const requestedUserEmail = searchParams.get('userEmail');

    // When logged out (no userEmail), never return real DB user/group data — return static demo data
    if (!requestedUserEmail || !requestedUserEmail.trim()) {
      return NextResponse.json(buildDemoDashboardData(requestedGroupId));
    }

    const cacheKey = getDashboardCacheKey(requestedUserEmail, requestedGroupId);
    const cachedPayload = await redisGet<Record<string, unknown>>(cacheKey);
    if (cachedPayload) {
      return NextResponse.json(cachedPayload, {
        headers: { 'X-Cache': 'HIT' },
      });
    }

    await connectToDatabase();

    // 1. Current logged-in user
    const currentUser = await User.findOne({ email: requestedUserEmail.trim().toLowerCase() }).lean();
    if (!currentUser) {
      return NextResponse.json({
        ...buildDemoDashboardData(requestedGroupId),
        userNotFound: true,
      });
    }

    // 2. Fetch all groups current user belongs to
    const memberships = await GroupMember.find({ userId: currentUser._id, status: 'active' }).lean();
    const groupIds = memberships.map((m) => m.groupId);

    const allGroups = await ChaiGroup.find({ _id: { $in: groupIds }, status: 'active' }).lean();
    const myGroupsCount = allGroups.length;
    const DEFAULT_INVITE_CODES = ['CHAI-OFFICE-99', 'CHAI-DOST-77', 'CHAI-WKND-22'];

    // Determine active group (strictly from groups the user is a member of)
    let currentGroup = requestedGroupId
      ? allGroups.find((g) => g._id.toString() === requestedGroupId)
      : allGroups[0];

    if (!currentGroup && allGroups.length > 0) {
      currentGroup = allGroups[0];
    }

    if (!currentGroup) {
      const notifications = await Notification.find({ userId: currentUser._id })
        .sort({ createdAt: -1 })
        .limit(10)
        .lean();
      const unreadNotificationsCount = await Notification.countDocuments({
        userId: currentUser._id,
        read: false,
      });

      return NextResponse.json({
        success: true,
        currentUser,
        currentGroup: null,
        members: [],
        todayDuty: null,
        lastBillAmount: 0,
        groups: [],
        recentActivity: [],
        notifications,
        unreadNotificationsCount,
        stats: {
          myGroupsCount: 0,
          chaiDaysThisMonth: 0,
          totalExpenses: 0,
          groupActiveRate: '0%',
        },
        message: 'No groups found. Create or join one to begin!',
      });
    }

    // 3. Ensure future schedule exists (fast indexed check before running generator)
    const now = getISTTodayDate();
    const todayStr = formatDateKey(now);
    const twentyDaysAhead = new Date(now);
    twentyDaysAhead.setDate(now.getDate() + 20);
    const twentyDaysAheadKey = formatDateKey(twentyDaysAhead);

    const hasFutureSchedule = await DutyAssignment.exists({
      groupId: currentGroup._id,
      dutyDate: { $gte: twentyDaysAheadKey },
    });
    if (!hasFutureSchedule) {
      await generateScheduleForGroup(currentGroup._id, 30);
    }

    const calStart = new Date(now);
    calStart.setDate(now.getDate() - 45);
    const calEnd = new Date(now);
    calEnd.setDate(now.getDate() + 45);
    const calStartKey = formatDateKey(calStart);
    const calEndKey = formatDateKey(calEnd);

    const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const startOfMonth = `${yearMonth}-01`;
    const endOfMonth = `${yearMonth}-31`;

    const [
      groupMembers,
      todayDutyExact,
      lastEntry,
      dutiesThisMonth,
      totalExpenseAgg,
      calendarDuties,
      recentActivity,
      notifications,
      groupEntries,
      groupMemberCounts,
      nextDutiesByGroup,
    ] = await Promise.all([
      GroupMember.find({ groupId: currentGroup._id, status: 'active' })
        .populate('userId', 'name avatar email')
        .sort({ rotationPosition: 1 })
        .lean(),
      DutyAssignment.findOne({
        groupId: currentGroup._id,
        dutyDate: todayStr,
      })
        .populate('assignedUserId', 'name avatar email')
        .lean(),
      ChaiEntry.findOne({ groupId: currentGroup._id })
        .sort({ dutyDate: -1 })
        .select('amount')
        .lean(),
      DutyAssignment.find({
        groupId: currentGroup._id,
        dutyDate: { $gte: startOfMonth, $lte: endOfMonth },
      })
        .select('dutyDate status')
        .lean(),
      ChaiEntry.aggregate([
        { $match: { groupId: currentGroup._id } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      DutyAssignment.find({
        groupId: currentGroup._id,
        dutyDate: { $gte: calStartKey, $lte: calEndKey },
      })
        .populate('assignedUserId', 'name avatar email')
        .sort({ dutyDate: 1 })
        .lean(),
      AuditLog.find({ groupId: currentGroup._id })
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
      Notification.find({ userId: currentUser._id })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      ChaiEntry.find({
        groupId: currentGroup._id,
        dutyDate: { $gte: calStartKey, $lte: calEndKey },
      })
        .select('dutyAssignmentId paidByUserId guestPayerName amount')
        .populate('paidByUserId', 'name avatar email')
        .lean(),
      GroupMember.aggregate([
        { $match: { groupId: { $in: groupIds }, status: 'active' } },
        { $group: { _id: '$groupId', count: { $sum: 1 } } },
      ]),
      DutyAssignment.aggregate([
        { $match: { groupId: { $in: groupIds }, dutyDate: { $gte: todayStr } } },
        { $sort: { dutyDate: 1 } },
        {
          $group: {
            _id: '$groupId',
            dutyDate: { $first: '$dutyDate' },
            assignedUserId: { $first: '$assignedUserId' },
          },
        },
        {
          $lookup: {
            from: 'users',
            localField: 'assignedUserId',
            foreignField: '_id',
            as: 'user',
          },
        },
        { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 1,
            dutyDate: 1,
            assignedUserId: { _id: '$user._id', name: '$user.name' },
          },
        },
      ]),
    ]);

    const todayDuty = todayDutyExact;

    let todayEntry = null;
    if (todayDuty && todayDuty.status === 'completed') {
      todayEntry =
        groupEntries.find(
          (entry) => entry.dutyAssignmentId?.toString() === todayDuty._id.toString()
        ) ||
        (await ChaiEntry.findOne({ dutyAssignmentId: todayDuty._id })
          .populate('paidByUserId', 'name avatar email')
          .lean());
    }

    const enrichedTodayDuty = todayDuty
      ? {
          ...todayDuty,
          status:
            todayDuty.dutyDate === todayStr && todayDuty.status === 'upcoming'
              ? 'pending'
              : todayDuty.status,
          paidByUser: todayEntry?.paidByUserId || null,
          guestPayerName: todayEntry?.guestPayerName || '',
          paidAmount: todayEntry?.amount,
        }
      : null;

    const completedThisMonth = dutiesThisMonth.filter((d) => d.status === 'completed').length;
    const eligibleDuties = dutiesThisMonth.filter(
      (d) => d.dutyDate < todayStr || d.status === 'completed' || d.status === 'skipped'
    );
    const groupActivePercent =
      eligibleDuties.length > 0
        ? Math.round((completedThisMonth / eligibleDuties.length) * 100)
        : 0;

    const totalExpenseAmount = totalExpenseAgg[0]?.total || 0;

    // Map member colors to duties
    const memberColorMap: Record<string, string> = {};
    groupMembers.forEach((gm) => {
      if (gm.userId && (gm.userId as unknown as { _id: string })._id) {
        memberColorMap[(gm.userId as unknown as { _id: string })._id.toString()] = gm.color;
      }
    });

    const payerByDutyId: Record<string, string> = {};
    groupEntries.forEach((entry) => {
      const dId = entry.dutyAssignmentId?.toString();
      if (!dId) return;
      if (entry.guestPayerName) {
        payerByDutyId[dId] = `${entry.guestPayerName} (Guest)`;
      } else {
        const payer = entry.paidByUserId as unknown as { name?: string } | null;
        if (payer?.name) {
          payerByDutyId[dId] = payer.name;
        }
      }
    });

    const enrichedCalendarDuties = calendarDuties.map((duty) => {
      const assignedId = (duty.assignedUserId as unknown as { _id: string })?._id?.toString() || '';
      const dutyIdStr = duty._id?.toString() || '';
      const status =
        duty.dutyDate === todayStr && duty.status === 'upcoming' ? 'pending' : duty.status;
      return {
        ...duty,
        status,
        memberColor: memberColorMap[assignedId] || '#F59E0B',
        paidByName: status === 'completed' ? payerByDutyId[dutyIdStr] || '' : '',
      };
    });

    // 9. Upcoming schedule (next 5 days, excluding today's duty if today is a working day)
    const upcomingSchedule = enrichedCalendarDuties
      .filter((d) => d.dutyDate >= todayStr && d.dutyDate !== todayDutyExact?.dutyDate)
      .slice(0, 5);

    // 10. Groups card data enriched with pre-aggregated member count and next duty (zero N+1 queries)
    const memberCountMap = new Map<string, number>();
    groupMemberCounts.forEach((row: { _id: { toString(): string }; count: number }) => {
      memberCountMap.set(row._id.toString(), row.count);
    });

    const nextDutyMap = new Map<
      string,
      { dutyDate: string; assignedUserId?: { _id?: { toString(): string }; name?: string } }
    >();
    nextDutiesByGroup.forEach(
      (row: {
        _id: { toString(): string };
        dutyDate: string;
        assignedUserId?: { _id?: { toString(): string }; name?: string };
      }) => {
        nextDutyMap.set(row._id.toString(), row);
      }
    );

    const enrichedGroups = allGroups.map((grp) => {
      const grpIdStr = grp._id.toString();
      const memCount = memberCountMap.get(grpIdStr) || 0;
      const userMem = memberships.find((m) => m.groupId.toString() === grpIdStr);
      const nextDuty = nextDutyMap.get(grpIdStr);

      const isDefaultGroup =
        !!grp.isDefault || DEFAULT_INVITE_CODES.includes(grp.inviteCode || '');
      const canDelete =
        !isDefaultGroup && grp.createdBy?.toString() === currentUser._id.toString();

      return {
        ...grp,
        role: userMem?.role || 'member',
        isDefault: isDefaultGroup,
        canDelete,
        memberCount: memCount,
        workingDaysCount: grp.workingDays ? grp.workingDays.length : 6,
        nextDuty: nextDuty
          ? {
              date: nextDuty.dutyDate,
              assignedTo: nextDuty.assignedUserId?.name || 'Pending',
              isUser:
                nextDuty.assignedUserId?._id?.toString() === currentUser._id.toString(),
            }
          : null,
      };
    });

    const unreadNotificationsCount = notifications.filter((n) => !n.read).length;

    const payload = {
      success: true,
      todayStr,
      currentUser,
      currentGroup,
      members: groupMembers,
      todayDuty: enrichedTodayDuty,
      lastBillAmount: lastEntry ? lastEntry.amount : 0,
      stats: {
        myGroupsCount,
        chaiDaysThisMonth: completedThisMonth,
        totalExpenses: totalExpenseAmount,
        groupActiveRate: `${groupActivePercent}%`,
      },
      calendarDuties: enrichedCalendarDuties,
      upcomingSchedule,
      groups: enrichedGroups,
      recentActivity,
      notifications,
      unreadNotificationsCount,
    };

    await redisSet(cacheKey, payload, 90);

    return NextResponse.json(payload, {
      headers: { 'X-Cache': 'MISS' },
    });
  } catch (error: unknown) {
    const err = error as Error;
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
