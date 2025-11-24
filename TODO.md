# Support Feature Implementation TODO

## Backend Development
- [ ] Update subservers/support.js: Add Support mongoose schema and full routes (post, approve, reject, edit, delete, interest, photo upload, etc.)

## Frontend Updates
- [ ] Update public/support.html: Fetch and display approved support posts as advertisements, add "Interested" button with modal for user submission
- [ ] Update public/postpage/supportpost.html: Change from localStorage to backend submission for approval
- [ ] Create/Update public/adminpanel/sup.html: Admin panel for approving, rejecting, editing support posts

## Integration
- [ ] Verify server.js mounts support router

## Testing
- [ ] Test posting support posts
- [ ] Test admin approval/rejection
- [ ] Test display on support.html
- [ ] Test interest submission
- [ ] Verify email notifications
