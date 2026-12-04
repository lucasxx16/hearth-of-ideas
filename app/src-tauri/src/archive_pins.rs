type Rect = (i32, i32, i32, i32);
type Point = (i32, i32);

// The arched window in the room art, built from disjoint rows of the
// transparent overlay. Only the glass/frame area can claim a click.
pub fn window_arch((x,y,r,b):Rect)->Vec<Rect>{
    let (w,h)=(r-x,b-y);
    [(0,3,43,57),(3,8,32,71),(8,14,22,80),(14,21,13,88),
     (21,30,7,94),(30,40,3,97),(40,87,0,100),(87,97,2,98),(97,100,4,63)]
     .into_iter().map(|(top,bot,left,right)|(x+w*left/100,y+h*top/100,x+w*right/100,y+h*bot/100)).collect()
}

/// Keep all exposed fragments without migrating the object off its artwork.
/// Every fragment is disjoint and icon-free.
pub fn clear_fragments(shape:&[Rect],work:Rect,busy:&[Rect])->Vec<Rect>{
    let intersect=|a:Rect,b:Rect|(a.0.max(b.0),a.1.max(b.1),a.2.min(b.2),a.3.min(b.3));
    let valid=|r:&Rect|r.0<r.2 && r.1<r.3;
    let area=|r:&Rect|(r.2-r.0)*(r.3-r.1);
    let mut parts:Vec<_>=shape.iter().map(|r|intersect(*r,work)).filter(valid).collect();
    for &obstacle in busy{
        let mut next=vec![];
        for p in parts {
            let i=intersect(p,obstacle);
            if !valid(&i){next.push(p);continue;}
            next.extend([(p.0,p.1,p.2,i.1),(p.0,i.3,p.2,p.3),(p.0,i.1,i.0,i.3),(i.2,i.1,p.2,i.3)].into_iter().filter(valid));
        }
        if next.len()>512 { next.sort_by_key(|r|std::cmp::Reverse(area(r)));next.truncate(512); }
        parts=next;
    }
    // Native popup positioning uses the most visible fragment as its anchor.
    parts.sort_by_key(|r|(std::cmp::Reverse(area(r)),r.1,r.0));
    parts
}

pub fn pick(anchor: Point, size: Point, previous: Option<Point>, work: Rect, busy: &[Rect]) -> Option<Point> {
    let (w,h) = size;
    let (l,t,r,b) = work;
    if r-l<w || b-t<h { return None; }
    let free = |(x,y): Point| x>=l && y>=t && x+w<=r && y+h<=b &&
        !busy.iter().any(|&(a,b,c,d)| x<c && x+w>a && y<d && y+h>b);
    if let Some(last)=previous.filter(|p|free(*p)) { return Some(last); }
    let (x,y)=(anchor.0.clamp(l,r-w), anchor.1.clamp(t,b-h));
    if free((x,y)) { return Some((x,y)); }
    // A closest clear point lies either at the ideal coordinate or on an
    // obstacle/work border in each dimension. Try each border's projection and
    // intersections, with deterministic tie breaking. Most calls exit above.
    let mut xs=vec![x,l,r-w];
    let mut ys=vec![y,t,b-h];
    for &(a,b,c,d) in busy {
        xs.extend([a-w,c].map(|v|v.clamp(l,r-w)));
        ys.extend([b-h,d].map(|v|v.clamp(t,work.3-h)));
    }
    xs.sort_unstable(); xs.dedup();
    ys.sort_unstable(); ys.dedup();
    let score=|(u,v): Point| {
        let dx=(u-x) as i64; let dy=(v-y) as i64;
        (dx*dx+dy*dy,dy.abs(),v,u)
    };
    let mut best:Option<Point>=None;
    for u in xs {
        for &v in &ys {
            let p=(u,v);
            if best.is_none_or(|last|score(p)<score(last)) && free(p) {best=Some(p);}
        }
    }
    best
}

/// Choose a useful rectangle inside a character's bounds. In contrast to a
/// badge, an invisible pet hit target must never migrate away from the pet.
pub fn part_inside(anchor: Rect, work: Rect, busy: &[Rect]) -> Option<Rect> {
    let intersect=|a:Rect,b:Rect|(a.0.max(b.0),a.1.max(b.1),a.2.min(b.2),a.3.min(b.3));
    let useful=|r:Rect|r.2-r.0>=16&&r.3-r.1>=16;
    let base=intersect(anchor,work);
    if !useful(base){return None;}
    let mut candidates=vec![base];
    for &icon in busy {
        let overlap=intersect(base,icon);
        if overlap.2<=overlap.0||overlap.3<=overlap.1 {continue;}
        let mut next=vec![];
        for r in candidates {
            let i=intersect(r,icon);
            if i.2<=i.0||i.3<=i.1 {next.push(r); continue;}
            next.extend([(r.0,r.1,i.0,r.3),(i.2,r.1,r.2,r.3),
                         (r.0,r.1,r.2,i.1),(r.0,i.3,r.2,r.3)].into_iter().filter(|p|useful(*p)));
        }
        next.sort_unstable(); next.dedup();
        // Bounded desktop-overlay work even with many dense icon clusters.
        if next.len()>256 {
            next.sort_unstable_by_key(|r| std::cmp::Reverse((r.2-r.0)*(r.3-r.1)));
            next.truncate(256);
        }
        candidates=next;
    }
    candidates.into_iter().max_by_key(|r|((r.2-r.0)*(r.3-r.1),
        -(r.0+r.2-anchor.0-anchor.2).abs()-(r.1+r.3-anchor.1-anchor.3).abs(),-r.1,-r.0))
}

#[cfg(test)]
mod tests {
    use super::*;
    const SCREEN:Rect=(4,4,800,600);
    const DOOR:Point=(110,250);
    const SIZE:Point=(90,32);
    #[test] fn fixed_window_preserves_all_exposed_pixels_and_icon_hole(){
        let bounds=(154,50,499,421);
        let arch=window_arch(bounds);
        let icon=(300,180,385,260);
        let pieces=clear_fragments(&arch,SCREEN,&[icon]);
        let hits=|x,y|pieces.iter().any(|&(l,t,r,b)|x>=l&&x<r&&y>=t&&y<b);
        assert!(hits(325,55));
        assert!(!hits(160,55));
        assert!(hits(215,200)&&hits(420,200)&&hits(335,310));
        assert!(!hits(335,200));
        for y in 50..421 {
            for x in 154..499 {
                let authored=arch.iter().any(|&(l,t,r,b)|x>=l&&x<r&&y>=t&&y<b);
                assert_eq!(hits(x,y),authored&&!(x>=300&&x<385&&y>=180&&y<260));
            }
        }
    }
    #[test] fn unobstructed_stays_authored() {assert_eq!(pick(DOOR,SIZE,None,SCREEN,&[]),Some(DOOR));}
    #[test] fn fully_covered_hall_is_drawn_whole_and_does_not_snap_back() {
        let icon=(104,245,211,287);
        let moved=pick(DOOR,SIZE,None,SCREEN,&[icon]).unwrap();
        assert_eq!(moved,(110,213));
        assert_eq!(pick(DOOR,SIZE,Some(moved),SCREEN,&[]),Some(moved));
        assert_eq!(pick(DOOR,SIZE,Some(moved),SCREEN,&[(220,277,270,339)]),Some(moved));
    }
    #[test] fn a_new_overlap_reseats_once_but_unrelated_polls_do_not_move_it() {
        let icon=(104,245,211,287);
        let moved=pick(DOOR,SIZE,Some(DOOR),SCREEN,&[icon]).unwrap();
        assert_ne!(moved,DOOR);
        assert_eq!(pick(DOOR,SIZE,Some(moved),SCREEN,&[icon]),Some(moved));
    }
    #[test] fn narrow_free_space_is_not_missed_by_grid_rounding() {
        assert_eq!(pick((0,0),(8,4),None,(0,0,27,8),&[(0,0,9,8),(17,0,27,8)]),Some((9,0)));
    }
    #[test] fn pet_stays_on_character_when_an_icon_covers_its_center() {
        let zone=(130,140,258,272);
        let icon=(169,159,223,240);
        let r=part_inside(zone,SCREEN,&[icon]).unwrap();
        assert!(r.0>=zone.0&&r.1>=zone.1&&r.2<=zone.2&&r.3<=zone.3);
        assert!(r.2<=icon.0||r.3<=icon.1||r.0>=icon.2||r.1>=icon.3);
        assert_eq!(part_inside(zone,SCREEN,&[zone]),None);
    }
    #[test] fn wide_plaque_uses_non_grid_gap_between_explorer_icons() {
        let boundary=(4,4,600,155);
        let icons=[(4,8,188,142),(413,8,588,142)];
        let plaque=(217,67);
        assert_eq!(pick((178,38),plaque,None,boundary,&icons),Some((188,38)));
        assert_eq!(pick((178,38),plaque,Some((188,38)),boundary,&[]),Some((188,38)));
    }
    #[test] fn no_space_returns_unavailable_not_an_occluding_hit_target() {
        assert_eq!(pick(DOOR,SIZE,None,SCREEN,&[SCREEN]),None);
    }
}

