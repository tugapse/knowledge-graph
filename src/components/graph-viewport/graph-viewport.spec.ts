import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi, describe, beforeEach, it, expect } from 'vitest';
import { GRAPH_SCENE_HOST_FACTORY, IGraphSceneHost } from '../../engine/graph-scene-host.token';
import { GraphViewportComponent } from './graph-viewport';

describe('GraphViewportComponent', () => {
  let component: GraphViewportComponent;
  let fixture: ComponentFixture<GraphViewportComponent>;
  let mockHost: IGraphSceneHost;

  beforeEach(async () => {
    mockHost = {
      setGraphData: vi.fn(),
      setSelection: vi.fn(),
      applyStyle: vi.fn(),
      flyTo: vi.fn(),
      resetCamera: vi.fn(),
      getScreenCoords: vi.fn().mockReturnValue({ x: 12, y: 34 }),
      dispose: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [GraphViewportComponent],
      providers: [
        {
          provide: GRAPH_SCENE_HOST_FACTORY,
          useValue: () => Promise.resolve(mockHost),
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(GraphViewportComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('delegates screen coordinate projection and camera reset to the scene host', () => {
    expect(component.getScreenCoords(1, 2, 3)).toEqual({ x: 12, y: 34 });
    component.resetCamera();
    expect(mockHost.resetCamera).toHaveBeenCalledTimes(1);
  });
});
